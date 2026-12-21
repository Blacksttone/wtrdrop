-- QR sticker pipeline (owner's plan): new orders wait in a list (requested) until Waterdrop accepts them,
-- then accepted → preparing → printing → shipped (sent to the supplier) → delivered (pasted at the customer's place).
alter table public.qr_sticker_orders drop constraint qr_sticker_orders_status_check;
alter table public.qr_sticker_orders add constraint qr_sticker_orders_status_check
  check (status in ('requested', 'accepted', 'preparing', 'printing', 'shipped', 'delivered', 'cancelled'));
drop index public.qr_sticker_orders_one_open;
drop index public.qr_sticker_orders_one_open_board;
create unique index qr_sticker_orders_one_open on public.qr_sticker_orders (customer_id)
  where kind = 'customer' and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped');
create unique index qr_sticker_orders_one_open_board on public.qr_sticker_orders (supplier_id)
  where kind = 'supplier' and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped');

create or replace function public.qr_order_create(p_kind text, p_supplier_id uuid, p_customer_id uuid, p_by uuid, p_note text, p_auto boolean, p_notify boolean)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  o public.qr_sticker_orders;
  s public.suppliers;
  c public.customers;
  v_user uuid;
  v_due date;
  v_what text;
begin
  select * into s from public.suppliers where id = p_supplier_id;
  if p_kind = 'customer' then
    select * into c from public.customers where id = p_customer_id;
    select * into o from public.qr_sticker_orders where kind = 'customer' and customer_id = c.id and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped');
    v_due := public.trial_end_date(c.created_at);
  else
    select * into o from public.qr_sticker_orders where kind = 'supplier' and supplier_id = s.id and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped');
    v_due := public.trial_end_date(s.created_at);
  end if;
  if o.id is not null then
    return o;
  end if;
  if v_due < public.supplier_local_date() then v_due := public.supplier_local_date() + 7; end if;  -- late joiners / re-orders
  insert into public.qr_sticker_orders (kind, supplier_id, customer_id, requested_by, note, due_on, auto)
  values (p_kind, s.id, c.id, p_by, nullif(left(trim(coalesce(p_note, '')), 300), ''), v_due, p_auto)
  returning * into o;
  if not p_notify then return o; end if;
  if p_kind = 'customer' then
    v_what := c.customer_name || coalesce(' · ' || nullif(c.branch_name, ''), '');
    for v_user in select public.qr_supplier_people(s.id) loop
      perform public.notify(v_user, 'qr_sticker', 'info',
        case when p_auto then 'New customer · QR sticker ordered' else 'QR sticker ordered' end,
        v_what || ': Waterdrop will send the QR sticker to you by ' || to_char(v_due, 'DD Mon') || '. Paste it at ' || c.address || '.',
        '/supplier/customers?tab=qr', jsonb_build_object('qr_order_id', o.id), 'qr_new:' || o.id || ':' || v_user);
    end loop;
    for v_user in select id from public.profiles where role = 'admin' and not is_disabled loop
      perform public.notify(v_user, 'qr_sticker', 'warning', 'QR sticker to print',
        v_what || ' (' || s.business_name || ') — send to the supplier by ' || to_char(v_due, 'DD Mon') || '.',
        '/admin/qr', jsonb_build_object('qr_order_id', o.id), 'qr_new:' || o.id || ':' || v_user);
    end loop;
  else
    for v_user in select id from public.profiles where role = 'admin' and not is_disabled loop
      perform public.notify(v_user, 'qr_sticker', 'warning', 'New supplier · QR board to print',
        s.business_name || ' (' || s.owner_name || ') joined — send their QR board by ' || to_char(v_due, 'DD Mon') || '.',
        '/admin/qr', jsonb_build_object('qr_order_id', o.id), 'qr_new:' || o.id || ':' || v_user);
    end loop;
  end if;
  return o;
end $$;

create or replace function public.admin_set_qr_status(p_order_ids uuid[], p_status text)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  o public.qr_sticker_orders;
  n integer := 0;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if p_status not in ('accepted', 'preparing', 'printing', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  for o in
    update public.qr_sticker_orders set status = p_status, updated_at = now(),
           delivered_at = case when p_status = 'delivered' then now() else delivered_at end
     where id = any (p_order_ids) and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped') and status <> p_status
    returning *
  loop
    perform public.qr_order_tell(o);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.set_qr_sticker_status(p_order_id uuid, p_status text)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  if p_status <> 'delivered' then
    raise exception 'Waterdrop updates this status. You can mark a sticker as pasted.' using errcode = '42501';
  end if;
  update public.qr_sticker_orders set status = 'delivered', updated_at = now(), delivered_at = now()
   where id = p_order_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped')
  returning * into o;
  if o.id is null then
    raise exception 'QR sticker order not found or already closed' using errcode = 'P0002';
  end if;
  perform public.qr_order_tell(o);
  return o;
end $$;

create or replace function public.admin_qr_orders(p_open_only boolean default true)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'kind', o.kind, 'status', o.status, 'due_on', o.due_on, 'auto', o.auto, 'note', o.note,
      'created_at', o.created_at, 'delivered_at', o.delivered_at,
      'supplier_id', s.id, 'business_name', s.business_name, 'supplier_phone', s.phone, 'supplier_address', s.address,
      'customer_id', c.id, 'customer_name', c.customer_name, 'branch_name', c.branch_name, 'address', c.address, 'phone', c.phone
    ) order by o.due_on nulls last, o.created_at)
    from public.qr_sticker_orders o
    join public.suppliers s on s.id = o.supplier_id
    left join public.customers c on c.id = o.customer_id
    where not p_open_only or o.status in ('requested', 'accepted', 'preparing', 'printing', 'shipped')), '[]'::jsonb);
end $$;

create or replace function public.qr_paste_question(p_customer_id uuid)
returns public.qr_sticker_orders
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  select * into o from public.qr_sticker_orders
   where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer'
     and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped') and paste_asked_at is null;
  return o;
end $$;

create or replace function public.answer_qr_pasted(p_customer_id uuid, p_pasted boolean)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  if p_pasted then
    update public.qr_sticker_orders set status = 'delivered', delivered_at = now(), updated_at = now(), paste_asked_at = coalesce(paste_asked_at, now())
     where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped')
    returning * into o;
    if o.id is not null then perform public.qr_order_tell(o); end if;
  else
    update public.qr_sticker_orders set paste_asked_at = now(), updated_at = now()
     where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'accepted', 'preparing', 'printing', 'shipped')
    returning * into o;
  end if;
  return o;
end $$;

create or replace function public.qr_order_tell(o public.qr_sticker_orders) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_msg text;
  v_title text;
begin
  if o.kind = 'supplier' then
    v_msg := case o.status
      when 'accepted' then 'Waterdrop accepted your QR board order.'
      when 'preparing' then 'Waterdrop is preparing your QR board.'
      when 'printing' then 'Waterdrop is printing your QR board.'
      when 'shipped' then 'Your Waterdrop QR board is on the way to you.'
      when 'delivered' then 'Your Waterdrop QR board is delivered. Put it up where customers can scan it.'
      else 'Your QR board order was cancelled.' end;
    for v_user in select public.qr_supplier_people(o.supplier_id) loop
      perform public.notify(v_user, 'qr_sticker', 'info', 'QR board update', v_msg, '/supplier/customers?tab=qr',
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  else
    v_title := case when o.status = 'delivered' then 'QR sticker pasted' else 'QR sticker update' end;
    v_msg := case o.status
      when 'accepted' then 'Waterdrop accepted your QR sticker order.'
      when 'preparing' then 'Waterdrop is preparing your QR sticker.'
      when 'printing' then 'Your Waterdrop QR sticker is being printed.'
      when 'shipped' then 'Your QR sticker is on the way. Your water supplier will paste it at your place.'
      when 'delivered' then 'Your water supplier pasted your Waterdrop QR sticker at your place. They scan it after each refill.'
      else 'Your QR sticker order was cancelled.' end;
    for v_user in select public.qr_customer_people(o.customer_id) loop
      perform public.notify(v_user, 'qr_sticker', case when o.status = 'delivered' then 'success' else 'info' end, v_title, v_msg, '/app/settings',
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  end if;
end $$;

-- Admin overview of one supplier's customers: also the order id (to move many at once) and the account name (for the sticker).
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
        'account_name', a.name, 'account_type', a.account_type, 'created_at', c.created_at,
        'status', c.status, 'blocked', c.blocked_at is not null, 'has_app', (c.user_id is not null or c.account_id is not null),
        'qr_scanned_at', c.qr_verified_at,
        'qr_order_id', q.id, 'qr_order_status', q.status, 'qr_order_at', q.created_at, 'qr_delivered_at', q.delivered_at, 'qr_due_on', q.due_on,
        'has_qr', (c.qr_verified_at is not null or exists (select 1 from public.qr_sticker_orders d where d.customer_id = c.id and d.status = 'delivered'))
      ) as x
      from public.customers c
      left join public.customer_accounts a on a.id = c.account_id
      left join lateral (select * from public.qr_sticker_orders q where q.customer_id = c.id and q.kind = 'customer' order by q.created_at desc limit 1) q on true
      where c.supplier_id = p_supplier_id
    ) s), '[]'::jsonb);
end $$;
