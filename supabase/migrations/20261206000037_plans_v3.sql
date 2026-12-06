-- =====================================================================
-- Waterdrop — plans v3 (Dec 2026, from the owner's plan sheet).
--  Supplier, by active customers (all kinds):
--    1–10 free · 11–20 ₹99 · 21–30 ₹199 · 31–40 ₹299 · 41–50 ₹359
--    above 50: ₹359 + ₹5 for every customer over 50.
--  Customer app fee (on the monthly water bill), by cans that month:
--    Home:    first 10 cans free, then ₹1 for each extra can.
--    Shop:    slabs — first 30 cans ₹1.50 each, cans 31–50 ₹1.25, above 50 ₹1.
--    Company: slabs — first 20 cans ₹2 each, cans 21–40 ₹1.50, above 40 ₹1.
--  Slabs work like tax slabs: each rate applies only to the cans in it,
--  so more cans never costs less. All amounts are admin-editable.
-- =====================================================================

alter table public.platform_pricing
  add column sup_tiers jsonb not null default
    '[{"max":10,"fee":0},{"max":20,"fee":99},{"max":30,"fee":199},{"max":40,"fee":299},{"max":50,"fee":359}]'::jsonb,
  add column sup_extra_per_customer numeric(10,2) not null default 5 check (sup_extra_per_customer >= 0),
  add column home_free_cans integer not null default 10 check (home_free_cans >= 0),
  add column home_per_extra_can numeric(10,2) not null default 1 check (home_per_extra_can >= 0),
  add column store_slabs jsonb not null default
    '[{"upto":30,"rate":1.5},{"upto":50,"rate":1.25},{"upto":null,"rate":1}]'::jsonb,
  add column company_slabs jsonb not null default
    '[{"upto":20,"rate":2},{"upto":40,"rate":1.5},{"upto":null,"rate":1}]'::jsonb;
-- Stores and companies no longer add a separate supplier charge; they count as customers.
update public.platform_pricing set sup_store_fee = 0, sup_company_fee = 0;

alter table public.platform_invoices drop constraint if exists platform_invoices_plan_check;
alter table public.platform_invoices add constraint platform_invoices_plan_check check (plan is null or plan between 1 and 20);
alter table public.customer_fee_bills drop constraint if exists customer_fee_bills_supplier_plan_check;
alter table public.customer_fee_bills add constraint customer_fee_bills_supplier_plan_check check (supplier_plan between 1 and 20);
alter table public.platform_invoices add column customers integer not null default 0;

-- Fee for a number of cans over slabs [{upto, rate}] (last slab upto = null = no limit).
create or replace function public.slab_fee(p_cans integer, p_slabs jsonb) returns numeric
language plpgsql immutable set search_path = public as $$
declare
  s jsonb;
  v_prev integer := 0;
  v_upto integer;
  v_total numeric := 0;
begin
  if coalesce(p_cans, 0) <= 0 then
    return 0;
  end if;
  for s in select value from jsonb_array_elements(p_slabs) loop
    v_upto := nullif(s ->> 'upto', '')::int;
    v_total := v_total + greatest(least(p_cans, coalesce(v_upto, p_cans)) - v_prev, 0) * (s ->> 'rate')::numeric;
    exit when v_upto is null or p_cans <= v_upto;
    v_prev := v_upto;
  end loop;
  return round(v_total, 2);
end $$;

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
    v_plan := v_plan + 1;  -- above the last tier
    v_base := v_last_fee + (v_all - v_last_max) * pr.sup_extra_per_customer;
  else
    v_base := v_last_fee;
  end if;
  if v_all = 0 then
    v_base := 0;
  end if;

  v_free := not coalesce(pr.fees_enabled, false) or s.id is null
            or date_trunc('month', s.created_at at time zone 'Asia/Kolkata')::date >= v_month;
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
            or date_trunc('month', c.created_at at time zone 'Asia/Kolkata')::date >= v_month
            or date_trunc('month', a.created_at at time zone 'Asia/Kolkata')::date >= v_month;
  return jsonb_build_object(
    'customer_id', c.id, 'name', coalesce(c.branch_name, c.customer_name), 'account_type', v_type,
    'supplier_plan', v_plan, 'month', v_month, 'cans', v_cans,
    'free_cans', case when v_type = 'home' then pr.home_free_cans end,
    'free_month', v_free,
    'amount', case when v_free then 0 else round(v_amount, 2) end
  );
end $$;

create or replace function public.generate_platform_invoice(p_supplier_id uuid, p_month date) returns public.platform_invoices
language plpgsql security definer set search_path = public as $$
declare
  s public.suppliers;
  pi public.platform_invoices;
  v_month date := date_trunc('month', p_month)::date;
  p jsonb;
  v_cust numeric;
  v_total numeric;
begin
  select * into s from public.suppliers where id = p_supplier_id;
  if s.id is null then
    raise exception 'Supplier not found' using errcode = 'P0002';
  end if;
  select * into pi from public.platform_invoices where supplier_id = s.id and month = v_month;
  if pi.status in ('paid', 'waived') then
    return pi;  -- settled bills are never changed
  end if;
  p := public.supplier_plan_for(s.id, v_month);
  select coalesce(sum(platform_fee), 0) into v_cust from public.invoices
  where supplier_id = s.id and date_trunc('month', invoice_date)::date = v_month;
  v_total := round((p ->> 'total')::numeric + v_cust, 2);
  insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, coworkers, coworker_fee,
                                        customer_fees, customer_fees_settled_online, total, status, due_date,
                                        plan, customers, home_customers, stores, store_fee, companies, company_fee)
  values (s.id, 'WDP-' || s.business_code || '-' || to_char(v_month, 'YYYYMM'), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          v_cust, 0, v_total, case when v_total <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'customers')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int,
          (p ->> 'store_fee')::numeric, (p ->> 'companies')::int, (p ->> 'company_fee')::numeric)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = excluded.customer_fees,
    customer_fees_settled_online = 0, total = excluded.total, status = excluded.status, plan = excluded.plan,
    customers = excluded.customers, home_customers = excluded.home_customers, stores = excluded.stores,
    store_fee = excluded.store_fee, companies = excluded.companies, company_fee = excluded.company_fee, generated_at = now()
  returning * into pi;
  return pi;
end $$;

create or replace function public.my_platform_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  pr public.platform_pricing;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  p jsonb;
  v_cust numeric;
begin
  if v_sid is null then
    raise exception 'Only the owner or a manager can see the Waterdrop bill' using errcode = '42501';
  end if;
  select * into pr from public.platform_pricing;
  p := public.supplier_plan_for(v_sid, v_month);
  select coalesce(sum(platform_fee), 0) into v_cust from public.invoices
  where supplier_id = v_sid and date_trunc('month', invoice_date)::date = v_month;
  return p || jsonb_build_object(
    'month', v_month,
    'customer_fees_so_far', v_cust,
    'estimate', (p ->> 'total')::numeric + v_cust,
    'prices', jsonb_build_object('tiers', pr.sup_tiers, 'extra_per_customer', pr.sup_extra_per_customer),
    'pay_to', jsonb_build_object('upi_id', pr.owner_upi_id, 'name', pr.owner_payee_name),
    'unpaid_total', (select coalesce(sum(total), 0) from public.platform_invoices where supplier_id = v_sid and status = 'unpaid')
  );
end $$;

create or replace function public.my_waterdrop_fee() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pr public.platform_pricing;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
begin
  select * into pr from public.platform_pricing;
  return jsonb_build_object(
    'month', v_month,
    'places', coalesce((select jsonb_agg(public.customer_fee_for(id, v_month) order by created_at)
                        from public.customers where id in (select public.my_billing_customer_ids()) and status = 'active'), '[]'::jsonb),
    'unpaid_total', (select coalesce(sum(amount), 0) from public.customer_fee_bills
                     where status = 'unpaid' and customer_id in (select public.my_billing_customer_ids())),
    'prices', jsonb_build_object('home_free_cans', pr.home_free_cans, 'home_per_extra_can', pr.home_per_extra_can,
                                 'store_slabs', pr.store_slabs, 'company_slabs', pr.company_slabs)
  );
end $$;

create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'supplier', jsonb_build_object('tiers', sup_tiers, 'extra_per_customer', sup_extra_per_customer),
    'home', jsonb_build_object('free_cans', home_free_cans, 'per_extra_can', home_per_extra_can),
    'store_slabs', store_slabs,
    'company_slabs', company_slabs)
  from public.platform_pricing;
$$;

-- Checks a slab list: rates >= 0, limits rising, only the last one open-ended.
create or replace function public.valid_slabs(p jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare s jsonb; i integer := 0; n integer; v_prev integer := 0; v_upto integer;
begin
  if jsonb_typeof(p) <> 'array' then return false; end if;
  n := jsonb_array_length(p);
  if n < 1 or n > 10 then return false; end if;
  for s in select value from jsonb_array_elements(p) loop
    i := i + 1;
    if (s ->> 'rate') is null or (s ->> 'rate')::numeric < 0 then return false; end if;
    v_upto := nullif(s ->> 'upto', '')::int;
    if i < n and (v_upto is null or v_upto <= v_prev) then return false; end if;
    if i = n and v_upto is not null then return false; end if;
    v_prev := coalesce(v_upto, v_prev);
  end loop;
  return true;
end $$;

create or replace function public.valid_tiers(p jsonb) returns boolean
language plpgsql immutable set search_path = public as $$
declare t jsonb; v_prev integer := 0;
begin
  if jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 10 then return false; end if;
  for t in select value from jsonb_array_elements(p) loop
    if (t ->> 'max') is null or (t ->> 'max')::int <= v_prev then return false; end if;
    if (t ->> 'fee') is null or (t ->> 'fee')::numeric < 0 then return false; end if;
    v_prev := (t ->> 'max')::int;
  end loop;
  return true;
end $$;

create or replace function public.admin_update_pricing(p jsonb) returns public.platform_pricing
language plpgsql security definer set search_path = public as $$
declare r public.platform_pricing;
begin
  perform public.require_admin();
  if p ? 'sup_tiers' and not public.valid_tiers(p -> 'sup_tiers') then
    raise exception 'Supplier plans: each plan must cover more customers than the one before' using errcode = '22023';
  end if;
  if (p ? 'store_slabs' and not public.valid_slabs(p -> 'store_slabs'))
     or (p ? 'company_slabs' and not public.valid_slabs(p -> 'company_slabs')) then
    raise exception 'Slabs: each limit must be higher than the one before, and the last has no limit' using errcode = '22023';
  end if;
  update public.platform_pricing set
    sup_tiers = coalesce(p -> 'sup_tiers', sup_tiers),
    sup_extra_per_customer = coalesce((p ->> 'sup_extra_per_customer')::numeric, sup_extra_per_customer),
    home_free_cans = coalesce((p ->> 'home_free_cans')::int, home_free_cans),
    home_per_extra_can = coalesce((p ->> 'home_per_extra_can')::numeric, home_per_extra_can),
    store_slabs = coalesce(p -> 'store_slabs', store_slabs),
    company_slabs = coalesce(p -> 'company_slabs', company_slabs),
    fees_enabled = coalesce((p ->> 'fees_enabled')::boolean, fees_enabled),
    owner_upi_id = case when p ? 'owner_upi_id' then nullif(trim(p ->> 'owner_upi_id'), '') else owner_upi_id end,
    owner_payee_name = case when p ? 'owner_payee_name' then nullif(trim(p ->> 'owner_payee_name'), '') else owner_payee_name end,
    updated_at = now(), updated_by = auth.uid()
  where id
  returning * into r;
  perform public.write_audit('platform.pricing_updated', 'platform_pricing', null, null, p);
  return r;
end $$;

drop function public.admin_platform_earnings(date);
create or replace function public.admin_platform_earnings(p_month date default null)
returns table (invoice_id uuid, supplier_id uuid, business_name text, month date, subscription_fee numeric, coworkers integer,
               coworker_fee numeric, customer_fees numeric, total numeric, status text, due_date date, paid_at timestamptz,
               payment_reference text, plan smallint, customers integer, home_customers integer, stores integer, store_fee numeric,
               companies integer, company_fee numeric)
language sql stable security definer set search_path = public as $$
  select pi.id, s.id, s.business_name, pi.month, pi.subscription_fee, pi.coworkers, pi.coworker_fee, pi.customer_fees,
         pi.total, pi.status, pi.due_date, pi.paid_at, pi.payment_reference, pi.plan, pi.customers, pi.home_customers, pi.stores,
         pi.store_fee, pi.companies, pi.company_fee
  from public.platform_invoices pi join public.suppliers s on s.id = pi.supplier_id
  where public.is_admin() and (p_month is null or pi.month = date_trunc('month', p_month)::date)
  order by pi.month desc, s.business_name;
$$;

do $$
begin
  execute 'revoke execute on function public.admin_platform_earnings(date) from public, anon';
  execute 'grant execute on function public.admin_platform_earnings(date) to authenticated, service_role';
  execute 'revoke execute on function public.slab_fee(integer, jsonb) from public, anon, authenticated';
  execute 'grant execute on function public.slab_fee(integer, jsonb) to service_role';
  execute 'revoke execute on function public.valid_slabs(jsonb) from public, anon, authenticated';
  execute 'revoke execute on function public.valid_tiers(jsonb) from public, anon, authenticated';
  execute 'grant execute on function public.valid_slabs(jsonb) to service_role';
  execute 'grant execute on function public.valid_tiers(jsonb) to service_role';
end $$;
