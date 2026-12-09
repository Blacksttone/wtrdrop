-- =====================================================================
-- Waterdrop — 50-day free trial for everyone, and the "Delivered" button
-- that works until the customer's QR sticker has been scanned once.
--  * Suppliers and customers: no Waterdrop fees for the first 50 days
--    (admin can change the number). A month that starts on or before the
--    last trial day is free.
--  * customers.qr_verified_at: set the first time a delivery person scans
--    the customer's QR sticker. Until then the supplier can mark an order
--    delivered without scanning; after that, deliveries go through the scan.
-- =====================================================================

alter table public.platform_pricing add column trial_days integer not null default 50 check (trial_days between 0 and 365);

-- Last free day for someone who joined at p_joined (India time).
create or replace function public.trial_end_date(p_joined timestamptz) returns date
language sql stable security definer set search_path = public as $$
  select (p_joined at time zone 'Asia/Kolkata')::date + (select trial_days from public.platform_pricing limit 1) - 1;
$$;

create or replace function public.supplier_plan_for(p_supplier_id uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pr public.platform_pricing;
  s public.suppliers;
  v_month date := date_trunc('month', p_month)::date;
  v_home integer;
  v_stores integer;
  v_companies integer;
  v_all integer;
  v_plan integer := 0;
  v_base numeric;
  v_last_max integer := 0;
  v_last_fee numeric := 0;
  t jsonb;
  v_free boolean;
begin
  select * into pr from public.platform_pricing;
  select * into s from public.suppliers where id = p_supplier_id;
  select count(*) filter (where coalesce(a.account_type::text, 'home') = 'home'),
         count(*) filter (where a.account_type::text = 'store'),
         count(*) filter (where a.account_type::text = 'company')
    into v_home, v_stores, v_companies
  from public.customers c left join public.customer_accounts a on a.id = c.account_id
  where c.supplier_id = p_supplier_id and c.status = 'active'
    and c.created_at < ((v_month + interval '1 month')::timestamp at time zone 'Asia/Kolkata');
  v_all := v_home + v_stores + v_companies;

  for t in select value from jsonb_array_elements(pr.sup_tiers) loop
    v_plan := v_plan + 1;
    v_last_max := (t ->> 'max')::int;
    v_last_fee := (t ->> 'fee')::numeric;
    exit when v_all <= v_last_max;
  end loop;
  if v_all > v_last_max then
    v_plan := v_plan + 1;  -- the top plan
    v_base := pr.sup_top_fee + (v_all - v_last_max) * pr.sup_extra_per_customer;
  else
    v_base := v_last_fee;
  end if;
  if v_all = 0 then
    v_base := 0;
  end if;

  -- Free trial: any month that starts on or before the last trial day is free.
  v_free := not coalesce(pr.fees_enabled, false) or s.id is null
            or v_month <= public.trial_end_date(s.created_at);
  return jsonb_build_object(
    'plan', greatest(v_plan, 1), 'customers', v_all, 'home_customers', v_home, 'stores', v_stores, 'companies', v_companies,
    'free_month', v_free,
    'base_fee', case when v_free then 0 else v_base end,
    'store_fee', case when v_free then 0 else v_stores * pr.sup_store_fee end,
    'company_fee', case when v_free then 0 else v_companies * pr.sup_company_fee end,
    'total', case when v_free then 0 else round(v_base + v_stores * pr.sup_store_fee + v_companies * pr.sup_company_fee, 2) end
  );
end $$;

create or replace function public.customer_fee_for(p_customer_id uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pr public.platform_pricing;
  c public.customers;
  a public.customer_accounts;
  v_month date := date_trunc('month', p_month)::date;
  v_type text;
  v_plan integer;
  v_cans integer;
  v_amount numeric := 0;
  v_free boolean;
begin
  select * into pr from public.platform_pricing;
  select * into c from public.customers where id = p_customer_id;
  if c.id is null then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
  select * into a from public.customer_accounts where id = c.account_id;
  v_type := coalesce(a.account_type::text, 'home');
  v_plan := (public.supplier_plan_for(c.supplier_id, v_month) ->> 'plan')::int;
  select coalesce(sum(coalesce(confirmed_quantity, 0) + adjusted_quantity), 0)::int into v_cans
  from public.deliveries
  where customer_id = c.id and status = 'confirmed'
    and delivery_date >= v_month and delivery_date < (v_month + interval '1 month')::date;

  if v_type = 'home' then
    v_amount := greatest(v_cans - pr.home_free_cans, 0) * pr.home_per_extra_can;
  elsif v_type = 'store' then
    v_amount := public.slab_fee(v_cans, pr.store_slabs);
  else
    v_amount := public.slab_fee(v_cans, pr.company_slabs);
  end if;

  v_free := not coalesce(pr.fees_enabled, false) or c.account_id is null or c.status <> 'active'
            or v_month <= public.trial_end_date(c.created_at)
            or v_month <= public.trial_end_date(a.created_at);
  return jsonb_build_object(
    'customer_id', c.id, 'name', coalesce(c.branch_name, c.customer_name), 'account_type', v_type,
    'supplier_plan', v_plan, 'month', v_month, 'cans', v_cans,
    'free_cans', case when v_type = 'home' then pr.home_free_cans end,
    'free_month', v_free,
    'amount', case when v_free then 0 else round(v_amount, 2) end
  );
end $$;

-- Trial status for the signed-in person (supplier owner/manager, or customer account).
create or replace function public.my_trial_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_joined timestamptz;
  v_role text;
  v_end date;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if v_uid is null then
    return null;
  end if;
  select s.created_at into v_joined from public.suppliers s where s.id = public.my_manager_supplier_id();
  if v_joined is not null then
    v_role := 'supplier';
  else
    select min(created_at) into v_joined from public.customers where id in (select public.my_billing_customer_ids());
    v_role := 'customer';
  end if;
  if v_joined is null then
    return jsonb_build_object('role', v_role, 'active', false);
  end if;
  v_end := public.trial_end_date(v_joined);
  return jsonb_build_object('role', v_role, 'trial_days', (select trial_days from public.platform_pricing limit 1),
    'ends_on', v_end, 'days_left', greatest(v_end - v_today + 1, 0), 'active', v_today <= v_end);
end $$;

-- QR sticker: first scan switches the customer to scan-only deliveries.
alter table public.customers add column qr_verified_at timestamptz;

create or replace function public.mark_customer_qr_verified(p_customer_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_supplier_member();
begin
  update public.customers set qr_verified_at = coalesce(qr_verified_at, now())
  where id = p_customer_id and supplier_id = v_sid;
  if not found then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
end $$;

-- Admin: trial length.
create or replace function public.admin_set_trial_days(p_days integer) returns integer
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if p_days not between 0 and 365 then
    raise exception 'Trial must be 0 to 365 days' using errcode = '22023';
  end if;
  update public.platform_pricing set trial_days = p_days, updated_at = now() where id;
  return p_days;
end $$;

revoke execute on function public.trial_end_date(timestamptz) from public, anon;
grant execute on function public.trial_end_date(timestamptz) to authenticated, service_role;
revoke execute on function public.my_trial_status() from public, anon;
grant execute on function public.my_trial_status() to authenticated, service_role;
revoke execute on function public.mark_customer_qr_verified(uuid) from public, anon;
grant execute on function public.mark_customer_qr_verified(uuid) to authenticated, service_role;
revoke execute on function public.admin_set_trial_days(integer) from public, anon;
grant execute on function public.admin_set_trial_days(integer) to authenticated, service_role;

-- Pricing page shows the trial length too.
create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'supplier', jsonb_build_object('tiers', sup_tiers, 'top_fee', sup_top_fee, 'extra_per_customer', sup_extra_per_customer),
    'home', jsonb_build_object('free_cans', home_free_cans, 'per_extra_can', home_per_extra_can),
    'store_slabs', store_slabs,
    'company_slabs', company_slabs,
    'trial_days', trial_days)
  from public.platform_pricing;
$$;
