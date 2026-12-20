-- =====================================================================
-- Home customer plans (Dec 2026, from the owner's sheet):
--   Single (living alone / bachelors): 1–10 cans a month free · 11–19 ₹10 ·
--     exactly 20 ₹20 · 21–30 ₹30 · 31–40 ₹40 · 41 and above ₹50.
--   Family (everyone else): first 15 cans free, above 15 cans ₹29 a month.
--   Bulk order: ₹10 extra in any month the customer places a bulk order.
-- Shops and companies are unchanged. All amounts are admin-editable.
-- =====================================================================
alter table public.platform_pricing
  add column if not exists home_single_tiers jsonb not null default
    '[{"max":10,"fee":0},{"max":19,"fee":10},{"max":20,"fee":20},{"max":30,"fee":30},{"max":40,"fee":40}]'::jsonb,
  add column if not exists home_single_top_fee numeric(10,2) not null default 50 check (home_single_top_fee >= 0),
  add column if not exists home_family_free_cans integer not null default 15 check (home_family_free_cans >= 0),
  add column if not exists home_family_fee numeric(10,2) not null default 29 check (home_family_fee >= 0),
  add column if not exists bulk_order_fee numeric(10,2) not null default 10 check (bulk_order_fee >= 0);
-- Older app versions read these two; keep them in line with the family plan.
update public.platform_pricing set home_free_cans = 15, home_per_extra_can = 0;

create or replace function public.home_plan_of(p_household text) returns text
language sql immutable set search_path = public as $$
  select case when p_household in ('single', 'shared_room') then 'single' else 'family' end;
$$;

-- Flat monthly fee from tiers [{max, fee}] by number of cans; above the last max → p_top.
create or replace function public.tier_fee(p_cans integer, p_tiers jsonb, p_top numeric) returns numeric
language sql immutable set search_path = public as $$
  select coalesce((select (t ->> 'fee')::numeric from jsonb_array_elements(p_tiers) t
                   where coalesce(p_cans, 0) <= (t ->> 'max')::int order by (t ->> 'max')::int limit 1), p_top);
$$;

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
  v_home_plan text;
  v_plan_fee numeric := 0;
  v_bulk_fee numeric := 0;
  v_free_cans integer;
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
    v_home_plan := public.home_plan_of(c.household_type);
    if v_home_plan = 'single' then
      v_free_cans := coalesce((pr.home_single_tiers -> 0 ->> 'max')::int, 0);
      v_plan_fee := public.tier_fee(v_cans, pr.home_single_tiers, pr.home_single_top_fee);
    else
      v_free_cans := pr.home_family_free_cans;
      v_plan_fee := case when v_cans > pr.home_family_free_cans then pr.home_family_fee else 0 end;
    end if;
    if exists (select 1 from public.orders o where o.customer_id = c.id and o.is_bulk and o.status not in ('cancelled', 'rejected')
               and (o.created_at at time zone 'Asia/Kolkata')::date >= v_month
               and (o.created_at at time zone 'Asia/Kolkata')::date < (v_month + interval '1 month')::date) then
      v_bulk_fee := pr.bulk_order_fee;
    end if;
    v_amount := v_plan_fee + v_bulk_fee;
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
    'free_cans', v_free_cans,
    'home_plan', v_home_plan,
    'plan_fee', case when v_free then 0 else round(v_plan_fee, 2) end,
    'bulk_fee', case when v_free then 0 else round(v_bulk_fee, 2) end,
    'free_month', v_free,
    'amount', case when v_free then 0 else round(v_amount, 2) end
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
                                 'home_single_tiers', pr.home_single_tiers, 'home_single_top_fee', pr.home_single_top_fee,
                                 'home_family_free_cans', pr.home_family_free_cans, 'home_family_fee', pr.home_family_fee,
                                 'bulk_order_fee', pr.bulk_order_fee,
                                 'store_slabs', pr.store_slabs, 'company_slabs', pr.company_slabs)
  );
end $$;

create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'supplier', jsonb_build_object('tiers', sup_tiers, 'top_fee', sup_top_fee, 'extra_per_customer', sup_extra_per_customer),
    'home', jsonb_build_object('free_cans', home_free_cans, 'per_extra_can', home_per_extra_can,
                               'single_tiers', home_single_tiers, 'single_top_fee', home_single_top_fee,
                               'family_free_cans', home_family_free_cans, 'family_fee', home_family_fee,
                               'bulk_order_fee', bulk_order_fee),
    'store_slabs', store_slabs,
    'company_slabs', company_slabs,
    'trial_days', trial_days)
  from public.platform_pricing;
$$;

create or replace function public.admin_update_pricing(p jsonb) returns public.platform_pricing
language plpgsql security definer set search_path = public as $$
declare r public.platform_pricing;
begin
  perform public.require_admin();
  if p ? 'sup_tiers' and not public.valid_tiers(p -> 'sup_tiers') then
    raise exception 'Supplier plans: each plan must cover more customers than the one before' using errcode = '22023';
  end if;
  if p ? 'home_single_tiers' and not public.valid_tiers(p -> 'home_single_tiers') then
    raise exception 'Single plan: each step must cover more cans than the one before' using errcode = '22023';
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
    home_single_tiers = coalesce(p -> 'home_single_tiers', home_single_tiers),
    home_single_top_fee = coalesce((p ->> 'home_single_top_fee')::numeric, home_single_top_fee),
    home_family_free_cans = coalesce((p ->> 'home_family_free_cans')::int, home_family_free_cans),
    home_family_fee = coalesce((p ->> 'home_family_fee')::numeric, home_family_fee),
    bulk_order_fee = coalesce((p ->> 'bulk_order_fee')::numeric, bulk_order_fee),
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

revoke execute on function public.home_plan_of(text) from public, anon;
revoke execute on function public.tier_fee(integer, jsonb, numeric) from public, anon;
grant execute on function public.home_plan_of(text) to authenticated, service_role;
grant execute on function public.tier_fee(integer, jsonb, numeric) to authenticated, service_role;
