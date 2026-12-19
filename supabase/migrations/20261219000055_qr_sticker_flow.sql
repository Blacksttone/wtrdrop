-- QR sticker flow (owner's plan):
--  * Every supplier gets a QR board and every customer place a QR sticker, ordered automatically on joining.
--  * It must reach them before their free trial ends (due_on = trial end).
--  * Waterdrop (admin) prints and sends every sticker to the supplier and updates the status;
--    the supplier pastes customers' stickers at their homes (or the first QR scan marks it delivered).
--  * Notifications: supplier joins → admins. Customer joins → supplier owner/managers + admins.
--    Admin status updates → the supplier only about their own board; the customer only about their own sticker.

alter table public.qr_sticker_orders alter column customer_id drop not null;
alter table public.qr_sticker_orders add column kind text not null default 'customer' check (kind in ('customer', 'supplier'));
alter table public.qr_sticker_orders add column due_on date;
alter table public.qr_sticker_orders add column auto boolean not null default false;
alter table public.qr_sticker_orders drop constraint qr_sticker_orders_status_check;
alter table public.qr_sticker_orders add constraint qr_sticker_orders_status_check
  check (status in ('requested', 'printing', 'shipped', 'delivered', 'cancelled'));
alter table public.qr_sticker_orders add constraint qr_sticker_orders_kind_check2
  check ((kind = 'customer') = (customer_id is not null));
drop index public.qr_sticker_orders_one_open;
create unique index qr_sticker_orders_one_open on public.qr_sticker_orders (customer_id)
  where kind = 'customer' and status in ('requested', 'printing', 'shipped');
create unique index qr_sticker_orders_one_open_board on public.qr_sticker_orders (supplier_id)
  where kind = 'supplier' and status in ('requested', 'printing', 'shipped');
update public.qr_sticker_orders o set due_on = public.trial_end_date(c.created_at) from public.customers c where c.id = o.customer_id and o.due_on is null;

-- People to tell. Supplier side: owner + active managers.
create or replace function public.qr_supplier_people(p_supplier_id uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select owner_id from public.suppliers where id = p_supplier_id
  union select user_id from public.supplier_staff where supplier_id = p_supplier_id and role = 'manager' and status = 'active';
$$;
-- Customer side: the place's own user + account owners / admins.
create or replace function public.qr_customer_people(p_customer_id uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select c.user_id from public.customers c where c.id = p_customer_id and c.user_id is not null
  union select m.user_id from public.customers c join public.customer_account_members m on m.account_id = c.account_id
   where c.id = p_customer_id and m.role in ('owner', 'admin');
$$;
revoke execute on function public.qr_supplier_people(uuid) from public, anon, authenticated;
revoke execute on function public.qr_customer_people(uuid) from public, anon, authenticated;

-- Creates (or returns the open) order and sends the "ordered" notifications.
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
    select * into o from public.qr_sticker_orders where kind = 'customer' and customer_id = c.id and status in ('requested', 'printing', 'shipped');
    v_due := public.trial_end_date(c.created_at);
  else
    select * into o from public.qr_sticker_orders where kind = 'supplier' and supplier_id = s.id and status in ('requested', 'printing', 'shipped');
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
revoke execute on function public.qr_order_create(text, uuid, uuid, uuid, text, boolean, boolean) from public, anon, authenticated;

-- Auto order on joining.
create or replace function public.tg_qr_order_on_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'suppliers' then
    perform public.qr_order_create('supplier', new.id, null, new.owner_id, null, true, true);
  else
    perform public.qr_order_create('customer', new.supplier_id, new.id, auth.uid(), null, true, true);
  end if;
  return new;
end $$;
revoke execute on function public.tg_qr_order_on_join() from public, anon, authenticated;
create trigger suppliers_qr_order after insert on public.suppliers for each row execute function public.tg_qr_order_on_join();
create trigger customers_qr_order after insert on public.customers for each row execute function public.tg_qr_order_on_join();

-- Customer: order again (lost / damaged sticker). Same alerts as joining.
create or replace function public.request_qr_sticker(p_customer_id uuid, p_note text default null)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare c public.customers := public.customer_for_actor(p_customer_id, false);
begin
  return public.qr_order_create('customer', c.supplier_id, c.id, auth.uid(), p_note, false, true);
end $$;

-- Supplier owner: order the business QR board again.
create or replace function public.request_qr_board(p_note text default null)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_active_supplier();
begin
  return public.qr_order_create('supplier', v_sid, null, auth.uid(), p_note, false, true);
end $$;
revoke execute on function public.request_qr_board(text) from public, anon;
grant execute on function public.request_qr_board(text) to authenticated;

-- Tells the right people about a status change.
create or replace function public.qr_order_tell(o public.qr_sticker_orders) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_msg text;
  v_link text;
begin
  if o.kind = 'supplier' then
    v_link := '/supplier/customers?tab=qr';
    v_msg := case o.status
      when 'printing' then 'Waterdrop is printing your QR board.'
      when 'shipped' then 'Your Waterdrop QR board is on the way to you.'
      when 'delivered' then 'Your Waterdrop QR board is delivered. Put it up where customers can scan it.'
      else 'Your QR board order was cancelled.' end;
    for v_user in select public.qr_supplier_people(o.supplier_id) loop
      perform public.notify(v_user, 'qr_sticker', 'info', 'QR board update', v_msg, v_link,
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  else
    v_link := '/app/settings';
    v_msg := case o.status
      when 'printing' then 'Your Waterdrop QR sticker is being printed.'
      when 'shipped' then 'Your QR sticker is on the way. Your water supplier will paste it at your place.'
      when 'delivered' then 'Your Waterdrop QR sticker is in place. The delivery person scans it after each refill.'
      else 'Your QR sticker order was cancelled.' end;
    for v_user in select public.qr_customer_people(o.customer_id) loop
      perform public.notify(v_user, 'qr_sticker', 'info', 'QR sticker update', v_msg, v_link,
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  end if;
end $$;
revoke execute on function public.qr_order_tell(public.qr_sticker_orders) from public, anon, authenticated;

-- Admin (Waterdrop): update one or many orders.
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
  if p_status not in ('printing', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Unknown status' using errcode = '22023';
  end if;
  for o in
    update public.qr_sticker_orders set status = p_status, updated_at = now(),
           delivered_at = case when p_status = 'delivered' then now() else delivered_at end
     where id = any (p_order_ids) and status in ('requested', 'printing', 'shipped') and status <> p_status
    returning *
  loop
    perform public.qr_order_tell(o);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.admin_set_qr_status(uuid[], text) from public, anon;
grant execute on function public.admin_set_qr_status(uuid[], text) to authenticated;

-- Supplier team: "Pasted at home" for a customer's sticker (only that).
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
   where id = p_order_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'printing', 'shipped')
  returning * into o;
  if o.id is null then
    raise exception 'QR sticker order not found or already closed' using errcode = 'P0002';
  end if;
  perform public.qr_order_tell(o);
  return o;
end $$;

-- First real scan of the sticker = it is in place.
create or replace function public.mark_customer_qr_verified(p_customer_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  update public.customers set qr_verified_at = coalesce(qr_verified_at, now())
  where id = p_customer_id and supplier_id = v_sid;
  if not found then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
  update public.qr_sticker_orders set status = 'delivered', updated_at = now(), delivered_at = now()
   where customer_id = p_customer_id and kind = 'customer' and status in ('requested', 'printing', 'shipped')
  returning * into o;
  if o.id is not null then perform public.qr_order_tell(o); end if;
end $$;

-- Admin: every QR order with names, oldest due first.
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
    where not p_open_only or o.status in ('requested', 'printing', 'shipped')), '[]'::jsonb);
end $$;
revoke execute on function public.admin_qr_orders(boolean) from public, anon;
grant execute on function public.admin_qr_orders(boolean) to authenticated;

-- Everyone already here gets theirs too (no alerts for the backlog).
select public.qr_order_create('supplier', s.id, null, s.owner_id, null, true, false)
  from public.suppliers s
 where not exists (select 1 from public.qr_sticker_orders o where o.kind = 'supplier' and o.supplier_id = s.id);
select public.qr_order_create('customer', c.supplier_id, c.id, null, null, true, false)
  from public.customers c
 where c.status = 'active' and c.qr_verified_at is null
   and not exists (select 1 from public.qr_sticker_orders o where o.customer_id = c.id);
