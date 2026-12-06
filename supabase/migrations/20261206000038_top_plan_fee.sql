-- Waterdrop — the plan above the last tier has its own flat fee (₹359 for 51+ customers),
-- with an optional extra per customer (now 0). Plan 5 (41–50) is ₹299.
alter table public.platform_pricing add column sup_top_fee numeric(10,2) not null default 359 check (sup_top_fee >= 0);
update public.platform_pricing
set sup_tiers = '[{"max":10,"fee":0},{"max":20,"fee":99},{"max":30,"fee":199},{"max":40,"fee":249},{"max":50,"fee":299}]'::jsonb,
    sup_top_fee = 359, sup_extra_per_customer = 0, updated_at = now();
alter table public.platform_pricing
  alter column sup_tiers set default '[{"max":10,"fee":0},{"max":20,"fee":99},{"max":30,"fee":199},{"max":40,"fee":249},{"max":50,"fee":299}]'::jsonb,
  alter column sup_extra_per_customer set default 0;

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
    'prices', jsonb_build_object('tiers', pr.sup_tiers, 'top_fee', pr.sup_top_fee, 'extra_per_customer', pr.sup_extra_per_customer),
    'pay_to', jsonb_build_object('upi_id', pr.owner_upi_id, 'name', pr.owner_payee_name),
    'unpaid_total', (select coalesce(sum(total), 0) from public.platform_invoices where supplier_id = v_sid and status = 'unpaid')
  );
end $$;

create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'supplier', jsonb_build_object('tiers', sup_tiers, 'top_fee', sup_top_fee, 'extra_per_customer', sup_extra_per_customer),
    'home', jsonb_build_object('free_cans', home_free_cans, 'per_extra_can', home_per_extra_can),
    'store_slabs', store_slabs,
    'company_slabs', company_slabs)
  from public.platform_pricing;
$$;

-- Accept the top plan fee too (everything else unchanged).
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
    sup_top_fee = coalesce((p ->> 'sup_top_fee')::numeric, sup_top_fee),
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
