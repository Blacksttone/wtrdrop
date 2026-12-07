-- =====================================================================
-- Waterdrop — automatic refill order when cans run low.
-- When a customer's confirmed full cans drop to their "auto order" level
-- (default 1 can), an order for their usual quantity goes to the supplier
-- by itself. Skipped if an order is already open, the customer is blocked
-- or on payment hold, the advance is unpaid, or the supplier is inactive.
-- Customers can change the level (1–5 cans) or turn it off.
-- =====================================================================

alter table public.customers
  add column auto_order_at integer default 1 check (auto_order_at is null or auto_order_at between 0 and 50);
comment on column public.customers.auto_order_at is 'Full cans left at which a refill is ordered automatically; null = off';

-- Usual refill size: last order, else half the weekly need, else 2.
create or replace function public.usual_refill_quantity(p_customer_id uuid) returns integer
language sql stable security definer set search_path = public as $$
  select greatest(coalesce(
    (select quantity from public.orders where customer_id = p_customer_id and status <> 'cancelled'
      order by created_at desc limit 1),
    (select nullif(ceil(weekly_required_cans / 2.0)::int, 0) from public.customers where id = p_customer_id),
    2), 1);
$$;

create or replace function public.auto_order_if_low(p_customer_id uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  c public.customers;
  st public.customer_stock;
  o public.orders;
  v_owner uuid;
begin
  select * into c from public.customers where id = p_customer_id;
  select * into st from public.customer_stock where customer_id = p_customer_id;
  if c.id is null or c.auto_order_at is null or st.customer_id is null or not st.has_opening_stock
     or st.current_stock > c.auto_order_at or c.status <> 'active' or c.blocked_at is not null then
    return null;
  end if;
  if not exists (select 1 from public.suppliers where id = c.supplier_id and status = 'active')
     or exists (select 1 from public.orders where customer_id = c.id
                and status in ('pending', 'accepted', 'preparing', 'out_for_delivery'))
     or (select payment_hold_at from public.customers where id = public.head_customer_id(c.id)) is not null
     or public.advance_pending(c.id) then
    return null;
  end if;
  insert into public.orders (supplier_id, customer_id, quantity, requested_delivery_date, delivery_instructions, created_by)
  values (c.supplier_id, c.id, public.usual_refill_quantity(c.id), public.customer_local_date(c.id), c.delivery_instructions, null)
  returning * into o;
  insert into public.order_status_history (order_id, from_status, to_status, changed_by, reason)
  values (o.id, null, 'pending', null, format('Automatic order: only %s can%s left', st.current_stock, case when st.current_stock = 1 then '' else 's' end));
  select owner_id into v_owner from public.suppliers where id = c.supplier_id;
  perform public.notify(v_owner, 'new_order', 'warning', format('Auto order: %s cans', o.quantity),
    format('%s has only %s can%s left. %s cans were ordered automatically.', coalesce(c.branch_name, c.customer_name),
           st.current_stock, case when st.current_stock = 1 then '' else 's' end, o.quantity),
    '/supplier/orders', jsonb_build_object('order_id', o.id));
  perform public.notify_customer(c.id, 'all', 'auto_refill', 'info', 'Refill ordered for you',
    format('Only %s can%s left, so we ordered %s cans from your supplier. You can change or cancel it in Orders.',
           st.current_stock, case when st.current_stock = 1 then '' else 's' end, o.quantity),
    '/app/orders', jsonb_build_object('order_id', o.id), 'auto-low:' || o.id);
  return o;
end $$;

-- Fires when the full-can count goes down to the customer's level.
create or replace function public.tg_auto_order_low_stock() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_at integer;
begin
  select auto_order_at into v_at from public.customers where id = new.customer_id;
  if v_at is not null and new.has_opening_stock and new.current_stock <= v_at
     and (tg_op = 'INSERT' or old.current_stock > v_at or not old.has_opening_stock) then
    perform public.auto_order_if_low(new.customer_id);
  end if;
  return new;
end $$;
create trigger customer_stock_auto_order after insert or update of current_stock, has_opening_stock on public.customer_stock
  for each row execute function public.tg_auto_order_low_stock();

-- Customer (or account admin) sets the level, or turns it off (null).
create or replace function public.set_auto_order_level(p_customer_id uuid, p_level integer) returns public.customers
language plpgsql security definer set search_path = public as $$
declare c public.customers;
begin
  if p_customer_id not in (select public.my_billing_customer_ids()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_level is not null and p_level not between 0 and 5 then
    raise exception 'Choose 0 to 5 cans' using errcode = '22023';
  end if;
  update public.customers set auto_order_at = p_level where id = p_customer_id returning * into c;
  perform public.auto_order_if_low(p_customer_id);  -- already low: order now
  return c;
end $$;

revoke execute on function public.auto_order_if_low(uuid) from public, anon, authenticated;
grant execute on function public.auto_order_if_low(uuid) to service_role;
revoke execute on function public.usual_refill_quantity(uuid) from public, anon;
grant execute on function public.usual_refill_quantity(uuid) to authenticated, service_role;
revoke execute on function public.set_auto_order_level(uuid, integer) from public, anon;
grant execute on function public.set_auto_order_level(uuid, integer) to authenticated, service_role;
