-- =====================================================================
-- Waterdrop — scheduled auto refill only orders when cans are low.
-- On a scheduled day, if the customer's confirmed full cans are still above
-- their auto-order level (default 1 can), no order is placed. Low stock still
-- orders by itself (auto_order_if_low), and customers can always order by hand.
-- =====================================================================
create or replace function public.run_refill_schedules(p_today date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s record;
  o public.orders;
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_dow smallint := extract(dow from coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date));
  v_owner uuid;
  n integer := 0;
begin
  for s in
    select r.*, c.supplier_id, c.customer_name, c.delivery_instructions, c.auto_order_at
    from public.refill_schedules r join public.customers c on c.id = r.customer_id
    join public.suppliers sp on sp.id = c.supplier_id
    where r.active and v_dow = any (r.weekdays) and (r.skip_until is null or r.skip_until <= v_today)  -- skip_until = first day it runs again
      and (r.last_run_date is null or r.last_run_date < v_today)
      and c.status = 'active' and c.blocked_at is null and sp.status = 'active'
  loop
    update public.refill_schedules set last_run_date = v_today where customer_id = s.customer_id;
    -- Still has enough full cans → no order today (orders only when stock is low).
    if exists (select 1 from public.customer_stock st where st.customer_id = s.customer_id
               and st.has_opening_stock and st.current_stock > coalesce(s.auto_order_at, 1)) then
      continue;
    end if;
    -- Already waiting for water, or on payment hold → skip today.
    if exists (select 1 from public.orders where customer_id = s.customer_id
               and status in ('pending', 'accepted', 'preparing', 'out_for_delivery'))
       or (select payment_hold_at from public.customers where id = public.head_customer_id(s.customer_id)) is not null
       or public.advance_pending(s.customer_id) then
      continue;
    end if;
    insert into public.orders (supplier_id, customer_id, quantity, requested_delivery_date, delivery_instructions, created_by)
    values (s.supplier_id, s.customer_id, s.quantity, v_today, s.delivery_instructions, null)
    returning * into o;
    insert into public.order_status_history (order_id, from_status, to_status, changed_by, reason)
    values (o.id, null, 'pending', null, 'Automatic refill');
    select owner_id into v_owner from public.suppliers where id = s.supplier_id;
    perform public.notify(v_owner, 'new_order', 'info', format('Auto refill: %s cans', o.quantity),
      format('%s''s weekly refill: %s cans for today.', s.customer_name, o.quantity),
      '/supplier/orders', jsonb_build_object('order_id', o.id));
    perform public.notify_customer(s.customer_id, 'all', 'auto_refill', 'info', 'Refill ordered for you',
      format('Your automatic refill of %s cans was ordered for today.', o.quantity),
      '/app/orders', jsonb_build_object('order_id', o.id), 'refill:' || o.id);
    perform public.refresh_prediction(s.customer_id);
    n := n + 1;
  end loop;
  return n;
end $$;
