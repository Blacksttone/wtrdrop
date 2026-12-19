-- Customers order a printed Waterdrop QR sticker from their supplier.
-- The supplier's owner and managers and every Waterdrop admin get a notification;
-- the supplier moves it requested → printing → delivered (or cancelled), and the customer is told.

alter table public.notifications drop constraint notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (notification_type = any (array[
  'low_stock', 'critical_stock', 'order_recommended', 'new_order', 'order_accepted', 'order_status', 'delivery_scheduled',
  'delivery_confirmation_required', 'delivery_confirmed', 'delivery_shortage', 'bill_generated', 'payment_due', 'payment_overdue',
  'payment_received', 'payment_submitted', 'correction_request', 'account', 'system', 'stock_check', 'auto_refill', 'feedback',
  'qr_sticker']));

create table public.qr_sticker_orders (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  requested_by uuid references public.profiles (id) on delete set null,
  status text not null default 'requested' check (status in ('requested', 'printing', 'delivered', 'cancelled')),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  delivered_at timestamptz
);
create index qr_sticker_orders_supplier_idx on public.qr_sticker_orders (supplier_id, created_at desc);
create index qr_sticker_orders_customer_idx on public.qr_sticker_orders (customer_id, created_at desc);
-- One open order per place at a time.
create unique index qr_sticker_orders_one_open on public.qr_sticker_orders (customer_id) where status in ('requested', 'printing');

alter table public.qr_sticker_orders enable row level security;
create policy qr_sticker_orders_read on public.qr_sticker_orders for select to authenticated
  using (supplier_id = public.my_supplier_id() or customer_id in (select public.my_customer_ids()) or public.is_admin());
revoke insert, update, delete on public.qr_sticker_orders from anon, authenticated;
grant select on public.qr_sticker_orders to authenticated;

-- Customer (or a family / team member who may act for the place): order the sticker.
create or replace function public.request_qr_sticker(p_customer_id uuid, p_note text default null)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  c public.customers := public.customer_for_actor(p_customer_id, false);
  o public.qr_sticker_orders;
  v_user uuid;
  v_who text;
begin
  select * into o from public.qr_sticker_orders where customer_id = c.id and status in ('requested', 'printing');
  if o.id is not null then
    return o;  -- already ordered: no duplicate, no second alert
  end if;
  insert into public.qr_sticker_orders (supplier_id, customer_id, requested_by, note)
  values (c.supplier_id, c.id, auth.uid(), nullif(left(trim(coalesce(p_note, '')), 300), ''))
  returning * into o;
  v_who := c.customer_name || coalesce(' · ' || nullif(c.branch_name, ''), '');
  -- Supplier owner and managers
  for v_user in
    select owner_id from public.suppliers where id = c.supplier_id
    union select user_id from public.supplier_staff where supplier_id = c.supplier_id and role = 'manager' and status = 'active'
  loop
    perform public.notify(v_user, 'qr_sticker', 'warning', 'QR sticker ordered',
      v_who || ' wants a printed Waterdrop QR sticker. Address: ' || c.address,
      '/supplier/customers?qr=1', jsonb_build_object('qr_order_id', o.id, 'customer_id', c.id), 'qr_sticker:' || o.id || ':' || v_user);
  end loop;
  -- Waterdrop admins
  for v_user in select id from public.profiles where role = 'admin' and not is_disabled loop
    perform public.notify(v_user, 'qr_sticker', 'info', 'QR sticker ordered',
      v_who || ' (' || (select business_name from public.suppliers where id = c.supplier_id) || ') ordered a QR sticker.',
      '/admin/suppliers', jsonb_build_object('qr_order_id', o.id, 'supplier_id', c.supplier_id), 'qr_sticker_admin:' || o.id || ':' || v_user);
  end loop;
  return o;
end $$;
revoke execute on function public.request_qr_sticker(uuid, text) from public, anon;
grant execute on function public.request_qr_sticker(uuid, text) to authenticated;

-- Supplier team: move the order along. The customer's people are told.
create or replace function public.set_qr_sticker_status(p_order_id uuid, p_status text)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
  c public.customers;
  v_user uuid;
  v_msg text;
begin
  if p_status not in ('printing', 'delivered', 'cancelled') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  select * into o from public.qr_sticker_orders where id = p_order_id and supplier_id = v_sid for update;
  if o.id is null then
    raise exception 'QR sticker order not found' using errcode = 'P0002';
  end if;
  if o.status in ('delivered', 'cancelled') then
    raise exception 'This QR sticker order is already closed' using errcode = '22023';
  end if;
  update public.qr_sticker_orders set status = p_status, updated_at = now(),
         delivered_at = case when p_status = 'delivered' then now() else delivered_at end
   where id = o.id returning * into o;
  select * into c from public.customers where id = o.customer_id;
  v_msg := case p_status
    when 'printing' then 'Your supplier is printing your Waterdrop QR sticker.'
    when 'delivered' then 'Your Waterdrop QR sticker is delivered. Stick it where your cans are kept.'
    else 'Your QR sticker order was cancelled by your supplier.' end;
  for v_user in
    select c.user_id where c.user_id is not null
    union select m.user_id from public.customer_account_members m where c.account_id is not null and m.account_id = c.account_id and m.role in ('owner', 'admin')
  loop
    perform public.notify(v_user, 'qr_sticker', 'info', 'QR sticker update', v_msg, '/app/settings',
      jsonb_build_object('qr_order_id', o.id), 'qr_sticker:' || o.id || ':' || p_status || ':' || v_user);
  end loop;
  return o;
end $$;
revoke execute on function public.set_qr_sticker_status(uuid, text) from public, anon;
grant execute on function public.set_qr_sticker_status(uuid, text) to authenticated;

-- Admin: a supplier's customers with QR status (sticker in use = scanned at least once, or delivered).
create or replace function public.admin_supplier_customers_qr(p_supplier_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x order by x ->> 'customer_name') from (
      select jsonb_build_object(
        'id', c.id, 'customer_name', c.customer_name, 'branch_name', c.branch_name, 'phone', c.phone, 'address', c.address,
        'status', c.status, 'blocked', c.blocked_at is not null, 'has_app', (c.user_id is not null or c.account_id is not null),
        'qr_scanned_at', c.qr_verified_at,
        'qr_order_status', q.status, 'qr_order_at', q.created_at, 'qr_delivered_at', q.delivered_at,
        'has_qr', (c.qr_verified_at is not null or exists (select 1 from public.qr_sticker_orders d where d.customer_id = c.id and d.status = 'delivered'))
      ) as x
      from public.customers c
      left join lateral (select * from public.qr_sticker_orders q where q.customer_id = c.id order by q.created_at desc limit 1) q on true
      where c.supplier_id = p_supplier_id
    ) s), '[]'::jsonb);
end $$;
revoke execute on function public.admin_supplier_customers_qr(uuid) from public, anon;
grant execute on function public.admin_supplier_customers_qr(uuid) to authenticated;
