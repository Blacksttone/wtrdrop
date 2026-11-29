-- ---------------------------------------------------------------------
-- 3. Supplier insights
-- ---------------------------------------------------------------------
-- Area = the last part of the address ("…, T Nagar" → "T Nagar").
create or replace function public.address_area(p_address text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(initcap(trim(regexp_replace(regexp_replace(coalesce(p_address, ''), '\s*[-–]?\s*\d{6}\s*$', ''), '^.*,', ''))), ''), 'Other');
$$;

create or replace function public.supplier_insights() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  if v_sid is null then
    raise exception 'Only the owner or a manager can see insights' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', v_today,
    -- Customers who used to take water but stopped (14–120 days), with no open order.
    'inactive', coalesce((select jsonb_agg(x order by x->>'last_delivery') from (
        select jsonb_build_object('customer_id', c.id, 'customer_name', c.customer_name, 'phone', c.phone,
                                  'last_delivery', max(d.delivery_date), 'days', v_today - max(d.delivery_date)) as x
        from public.customers c join public.deliveries d on d.customer_id = c.id and d.status = 'confirmed'
        where c.supplier_id = v_sid and c.status = 'active' and c.blocked_at is null
          and not exists (select 1 from public.orders o where o.customer_id = c.id and o.status in ('pending','accepted','preparing','out_for_delivery'))
        group by c.id, c.customer_name, c.phone
        having max(d.delivery_date) between v_today - 120 and v_today - 14
        limit 30) t), '[]'::jsonb),
    -- This month vs the same days of last month.
    'month', (select jsonb_build_object(
        'cans', coalesce(sum(confirmed_quantity + adjusted_quantity) filter (where delivery_date >= v_month), 0),
        'revenue', coalesce(round(sum((confirmed_quantity + adjusted_quantity) * unit_price) filter (where delivery_date >= v_month), 2), 0),
        'last_cans', coalesce(sum(confirmed_quantity + adjusted_quantity) filter (where delivery_date >= (v_month - interval '1 month')::date
                                                      and delivery_date <= (v_today - interval '1 month')::date), 0),
        'last_revenue', coalesce(round(sum((confirmed_quantity + adjusted_quantity) * unit_price) filter (where delivery_date >= (v_month - interval '1 month')::date
                                                      and delivery_date <= (v_today - interval '1 month')::date), 2), 0))
      from public.deliveries where supplier_id = v_sid and status = 'confirmed' and delivery_date >= (v_month - interval '1 month')::date),
    -- Cans by area, last 30 days.
    'areas', coalesce((select jsonb_agg(x order by (x->>'cans')::int desc) from (
        select jsonb_build_object('area', public.address_area(c.address), 'customers', count(distinct c.id),
                                  'cans', coalesce(sum(d.confirmed_quantity + d.adjusted_quantity), 0)) as x
        from public.customers c
        left join public.deliveries d on d.customer_id = c.id and d.status = 'confirmed' and d.delivery_date > v_today - 30
        where c.supplier_id = v_sid and c.status = 'active'
        group by public.address_area(c.address)
        order by coalesce(sum(d.confirmed_quantity + d.adjusted_quantity), 0) desc limit 12) t), '[]'::jsonb),
    -- Cans by weekday, last 8 weeks (0 = Sunday).
    'weekdays', (select jsonb_agg(jsonb_build_object('dow', g.dow, 'cans', coalesce(w.cans, 0)) order by g.dow)
       from generate_series(0, 6) g(dow)
       left join (select extract(dow from delivery_date)::int dow, sum(confirmed_quantity + adjusted_quantity) cans
                  from public.deliveries where supplier_id = v_sid and status = 'confirmed' and delivery_date > v_today - 56
                  group by 1) w on w.dow = g.dow),
    -- Next 7 days: weekly need if set, else recent average, else the configured daily use.
    'next_week_cans', (select coalesce(sum(coalesce(c.weekly_required_cans, ceil(s.avg_daily_consumption * 7), c.daily_consumption * 7)), 0)::int
       from public.customers c left join public.customer_stock s on s.customer_id = c.id
       where c.supplier_id = v_sid and c.status = 'active' and c.blocked_at is null),
    'bottle_cases_month', (select coalesce(sum(quantity), 0) from public.product_sales where supplier_id = v_sid and sale_date >= v_month),
    'advances', (select jsonb_build_object('pending', count(*) filter (where public.advance_pending(id)),
                                           'received', coalesce(sum(advance_paid_amount), 0))
       from public.customers where supplier_id = v_sid)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.upsert_product(text, integer, numeric, boolean)', 'public.set_order_items(uuid, jsonb)',
                           'public.record_product_sale(uuid, uuid, integer, uuid, date)', 'public.set_join_advance(numeric)',
                           'public.settle_join_advance(uuid, boolean)', 'public.advance_pending(uuid)',
                           'public.supplier_insights()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  execute 'revoke execute on function public.customers_join_advance() from public, anon, authenticated';
end $$;
