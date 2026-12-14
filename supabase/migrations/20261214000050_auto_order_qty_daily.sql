-- Auto order quantity = weekly required cans; if not set, daily use × 7; else last order; else 2.
create or replace function public.usual_refill_quantity(p_customer_id uuid) returns integer
language sql stable security definer set search_path = public as $$
  select least(1000, greatest(coalesce(
    (select nullif(weekly_required_cans, 0) from public.customers where id = p_customer_id),
    (select nullif(daily_consumption, 0) * 7 from public.customers where id = p_customer_id),
    (select quantity from public.orders where customer_id = p_customer_id and status <> 'cancelled'
      order by created_at desc limit 1),
    2), 1));
$$;
