-- =====================================================================
-- Waterdrop — new plans (Dec 2026).
--  Supplier (monthly, by the number of home customers):
--    Plan 1: 1–10 customers  ₹29
--    Plan 2: 11–30 customers ₹99
--    Plan 3: 31+ customers   ₹5 × every customer
--    + ₹10 for every store and ₹29 for every company they serve.
--  Customers pay Waterdrop themselves, online, once a month, by the cans
--  delivered that month:
--    Home:    free up to 10 / 15 / 20 cans (supplier on plan 1 / 2 / 3);
--             above that ₹10 (plan 1) or ₹29 (plans 2 and 3) for the month.
--    Store:   1–50 cans ₹10; above 50, ₹1 × every can.
--    Company: ₹2 × every can.
--  The calendar month someone joins is free. All amounts are admin-editable.
--  Service fees are no longer added to the supplier's water bill.
-- =====================================================================

alter table public.platform_pricing
  add column sup_t1_max integer not null default 10 check (sup_t1_max >= 1),
  add column sup_t1_fee numeric(10,2) not null default 29 check (sup_t1_fee >= 0),
  add column sup_t2_max integer not null default 30 check (sup_t2_max >= 2),
  add column sup_t2_fee numeric(10,2) not null default 99 check (sup_t2_fee >= 0),
  add column sup_t3_per_customer numeric(10,2) not null default 5 check (sup_t3_per_customer >= 0),
  add column sup_store_fee numeric(10,2) not null default 10 check (sup_store_fee >= 0),
  add column sup_company_fee numeric(10,2) not null default 29 check (sup_company_fee >= 0),
  add column home_t1_free integer not null default 10 check (home_t1_free >= 0),
  add column home_t1_fee numeric(10,2) not null default 10 check (home_t1_fee >= 0),
  add column home_t2_free integer not null default 15 check (home_t2_free >= 0),
  add column home_t2_fee numeric(10,2) not null default 29 check (home_t2_fee >= 0),
  add column home_t3_free integer not null default 20 check (home_t3_free >= 0),
  add column home_t3_fee numeric(10,2) not null default 29 check (home_t3_fee >= 0),
  add column store_base_cans integer not null default 50 check (store_base_cans >= 1),
  add column store_base_fee numeric(10,2) not null default 10 check (store_base_fee >= 0),
  add column store_per_can numeric(10,2) not null default 1 check (store_per_can >= 0),
  add column company_per_can numeric(10,2) not null default 2 check (company_per_can >= 0);

-- Supplier bill breakdown for the new plans.
alter table public.platform_invoices
  add column plan smallint check (plan is null or plan between 1 and 3),
  add column home_customers integer not null default 0,
  add column stores integer not null default 0,
  add column store_fee numeric(12,2) not null default 0,
  add column companies integer not null default 0,
  add column company_fee numeric(12,2) not null default 0;

-- Customers no longer pay the service fee through the supplier's water bill.
create or replace function public.branch_platform_fee(p_customer_id uuid, p_month date) returns numeric
language sql stable security definer set search_path = public as $$
  select 0::numeric;
$$;

-- The supplier's plan for a month: counts its active customers by kind.
create or replace function public.supplier_plan_for(p_supplier_id uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  pr public.platform_pricing;
  s public.suppliers;
  v_month date := date_trunc('month', p_month)::date;
  v_home integer;
  v_stores integer;
  v_companies integer;
  v_plan integer;
  v_base numeric;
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
  v_plan := case when v_home <= pr.sup_t1_max then 1 when v_home <= pr.sup_t2_max then 2 else 3 end;
  v_base := case when v_home = 0 then 0 when v_plan = 1 then pr.sup_t1_fee when v_plan = 2 then pr.sup_t2_fee
                 else v_home * pr.sup_t3_per_customer end;
  v_free := not coalesce(pr.fees_enabled, false) or s.id is null
            or date_trunc('month', s.created_at at time zone 'Asia/Kolkata')::date >= v_month;
  return jsonb_build_object(
    'plan', v_plan, 'home_customers', v_home, 'stores', v_stores, 'companies', v_companies,
    'free_month', v_free,
    'base_fee', case when v_free then 0 else v_base end,
    'store_fee', case when v_free then 0 else v_stores * pr.sup_store_fee end,
    'company_fee', case when v_free then 0 else v_companies * pr.sup_company_fee end,
    'total', case when v_free then 0 else round(v_base + v_stores * pr.sup_store_fee + v_companies * pr.sup_company_fee, 2) end
  );
end $$;

-- One customer place's Waterdrop fee for a month (cans = confirmed deliveries that month).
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
  v_free_cans integer;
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
  v_free_cans := case v_plan when 1 then pr.home_t1_free when 2 then pr.home_t2_free else pr.home_t3_free end;

  if v_type = 'home' then
    if v_cans > v_free_cans then
      v_amount := case v_plan when 1 then pr.home_t1_fee when 2 then pr.home_t2_fee else pr.home_t3_fee end;
    end if;
  elsif v_type = 'store' then
    v_amount := case when v_cans = 0 then 0 when v_cans <= pr.store_base_cans then pr.store_base_fee
                     else v_cans * pr.store_per_can end;
  else
    v_amount := v_cans * pr.company_per_can;
  end if;

  -- Only people using the app pay; the calendar month they joined is free.
  v_free := not coalesce(pr.fees_enabled, false) or c.account_id is null or c.status <> 'active'
            or date_trunc('month', c.created_at at time zone 'Asia/Kolkata')::date >= v_month
            or date_trunc('month', a.created_at at time zone 'Asia/Kolkata')::date >= v_month;
  return jsonb_build_object(
    'customer_id', c.id, 'name', coalesce(c.branch_name, c.customer_name), 'account_type', v_type,
    'supplier_plan', v_plan, 'month', v_month, 'cans', v_cans,
    'free_cans', case when v_type = 'home' then v_free_cans end,
    'free_month', v_free,
    'amount', case when v_free then 0 else round(v_amount, 2) end
  );
end $$;

-- Monthly Waterdrop fee bills for customers (paid online to Waterdrop).
create table public.customer_fee_bills (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete restrict,
  account_id uuid references public.customer_accounts (id) on delete set null,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  bill_number text not null unique,
  month date not null check (month = date_trunc('month', month)::date),
  account_type text not null check (account_type in ('home', 'store', 'company')),
  supplier_plan smallint not null check (supplier_plan between 1 and 3),
  cans integer not null default 0,
  free_cans integer,
  amount numeric(12,2) not null check (amount >= 0),
  status text not null default 'unpaid' check (status in ('unpaid', 'paid', 'waived')),
  due_date date not null,
  paid_at timestamptz,
  payment_reference text check (payment_reference is null or char_length(payment_reference) <= 120),
  generated_at timestamptz not null default now(),
  constraint customer_fee_bills_month_uq unique (customer_id, month)
);
create index customer_fee_bills_status_idx on public.customer_fee_bills (status, month);
alter table public.customer_fee_bills enable row level security;
create policy customer_fee_bills_select on public.customer_fee_bills for select to authenticated using (
  customer_id in (select public.my_billing_customer_ids()) or public.is_admin()
);
revoke insert, update, delete on public.customer_fee_bills from authenticated;
revoke all on public.customer_fee_bills from anon;

-- Builds (or refreshes, while unpaid) one place's fee bill. Nothing to pay = no bill.
create or replace function public.generate_customer_fee_bill(p_customer_id uuid, p_month date) returns public.customer_fee_bills
language plpgsql security definer set search_path = public as $$
declare
  f jsonb := public.customer_fee_for(p_customer_id, p_month);
  c public.customers;
  b public.customer_fee_bills;
  v_month date := date_trunc('month', p_month)::date;
begin
  select * into b from public.customer_fee_bills where customer_id = p_customer_id and month = v_month;
  if b.status in ('paid', 'waived') then
    return b;
  end if;
  if (f ->> 'amount')::numeric <= 0 then
    delete from public.customer_fee_bills where id = b.id;
    return null;
  end if;
  select * into c from public.customers where id = p_customer_id;
  insert into public.customer_fee_bills (customer_id, account_id, supplier_id, bill_number, month, account_type, supplier_plan,
                                         cans, free_cans, amount, due_date)
  values (c.id, c.account_id, c.supplier_id,
          'WDF-' || upper(substr(replace(c.id::text, '-', ''), 1, 8)) || '-' || to_char(v_month, 'YYYYMM'),
          v_month, f ->> 'account_type', (f ->> 'supplier_plan')::int, (f ->> 'cans')::int, (f ->> 'free_cans')::int,
          (f ->> 'amount')::numeric, (v_month + interval '1 month')::date + 9)
  on conflict (customer_id, month) do update set
    account_type = excluded.account_type, supplier_plan = excluded.supplier_plan, cans = excluded.cans,
    free_cans = excluded.free_cans, amount = excluded.amount, generated_at = now()
  returning * into b;
  return b;
end $$;

-- Supplier Waterdrop bill on the new plans.
create or replace function public.generate_platform_invoice(p_supplier_id uuid, p_month date) returns public.platform_invoices
language plpgsql security definer set search_path = public as $$
declare
  s public.suppliers;
  pi public.platform_invoices;
  v_month date := date_trunc('month', p_month)::date;
  p jsonb;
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
  v_total := (p ->> 'total')::numeric;
  insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, coworkers, coworker_fee,
                                        customer_fees, customer_fees_settled_online, total, status, due_date,
                                        plan, home_customers, stores, store_fee, companies, company_fee)
  values (s.id, 'WDP-' || s.business_code || '-' || to_char(v_month, 'YYYYMM'), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          0, 0, v_total, case when v_total <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int, (p ->> 'store_fee')::numeric,
          (p ->> 'companies')::int, (p ->> 'company_fee')::numeric)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = 0,
    customer_fees_settled_online = 0, total = excluded.total, status = excluded.status, plan = excluded.plan,
    home_customers = excluded.home_customers, stores = excluded.stores, store_fee = excluded.store_fee,
    companies = excluded.companies, company_fee = excluded.company_fee, generated_at = now()
  returning * into pi;
  return pi;
end $$;

-- Monthly job (1st, India time): supplier bills and customer fee bills for the previous month.
create or replace function public.run_platform_billing(p_as_of date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_month date := (date_trunc('month', coalesce(p_as_of, (now() at time zone 'Asia/Kolkata')::date)) - interval '1 month')::date;
  s record;
  c record;
  pi public.platform_invoices;
  b public.customer_fee_bills;
  n integer := 0;
begin
  for s in select id, owner_id from public.suppliers where status = 'active' loop
    pi := public.generate_platform_invoice(s.id, v_month);
    if pi.status = 'unpaid' and pi.total > 0 then
      perform public.notify(s.owner_id, 'payment_due', 'warning', 'Your Waterdrop bill is ready',
        format('Waterdrop bill for %s: ₹%s, due %s.', to_char(v_month, 'Mon YYYY'), to_char(pi.total, 'FM999999990.00'),
               to_char(pi.due_date, 'DD Mon')),
        '/supplier/waterdrop-bill', jsonb_build_object('platform_invoice_id', pi.id), 'platform-bill:' || pi.id);
      n := n + 1;
    end if;
  end loop;
  for c in select id from public.customers where status = 'active' and account_id is not null loop
    b := public.generate_customer_fee_bill(c.id, v_month);
    if b.id is not null and b.status = 'unpaid' then
      perform public.notify_customer(c.id, 'billing', 'payment_due', 'info', 'Waterdrop service fee',
        format('Waterdrop fee for %s: ₹%s (%s cans). Pay in the app by %s.', to_char(v_month, 'Mon YYYY'),
               to_char(b.amount, 'FM999999990.00'), b.cans, to_char(b.due_date, 'DD Mon')),
        '/app/waterdrop-fee', jsonb_build_object('fee_bill_id', b.id), 'fee-bill:' || b.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- Supplier: this month so far + plan.
create or replace function public.my_platform_summary() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  pr public.platform_pricing;
  v_month date := date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date;
  p jsonb;
begin
  if v_sid is null then
    raise exception 'Only the owner or a manager can see the Waterdrop bill' using errcode = '42501';
  end if;
  select * into pr from public.platform_pricing;
  p := public.supplier_plan_for(v_sid, v_month);
  return p || jsonb_build_object(
    'month', v_month,
    'estimate', (p ->> 'total')::numeric,
    'prices', jsonb_build_object('t1_max', pr.sup_t1_max, 't1_fee', pr.sup_t1_fee, 't2_max', pr.sup_t2_max, 't2_fee', pr.sup_t2_fee,
                                 't3_per_customer', pr.sup_t3_per_customer, 'store', pr.sup_store_fee, 'company', pr.sup_company_fee),
    'pay_to', jsonb_build_object('upi_id', pr.owner_upi_id, 'name', pr.owner_payee_name),
    'unpaid_total', (select coalesce(sum(total), 0) from public.platform_invoices where supplier_id = v_sid and status = 'unpaid')
  );
end $$;

-- Customer: each place's fee so far this month, the price list, and unpaid total.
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
    'prices', jsonb_build_object('home', jsonb_build_array(
                                    jsonb_build_object('free', pr.home_t1_free, 'fee', pr.home_t1_fee),
                                    jsonb_build_object('free', pr.home_t2_free, 'fee', pr.home_t2_fee),
                                    jsonb_build_object('free', pr.home_t3_free, 'fee', pr.home_t3_fee)),
                                 'store_base_cans', pr.store_base_cans, 'store_base_fee', pr.store_base_fee,
                                 'store_per_can', pr.store_per_can, 'company_per_can', pr.company_per_can)
  );
end $$;

-- Public price list (website pricing page, no sign-in).
create or replace function public.public_plans() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'supplier', jsonb_build_object('t1_max', sup_t1_max, 't1_fee', sup_t1_fee, 't2_max', sup_t2_max, 't2_fee', sup_t2_fee,
                                   't3_per_customer', sup_t3_per_customer, 'store', sup_store_fee, 'company', sup_company_fee),
    'home', jsonb_build_array(jsonb_build_object('free', home_t1_free, 'fee', home_t1_fee),
                              jsonb_build_object('free', home_t2_free, 'fee', home_t2_fee),
                              jsonb_build_object('free', home_t3_free, 'fee', home_t3_fee)),
    'store', jsonb_build_object('base_cans', store_base_cans, 'base_fee', store_base_fee, 'per_can', store_per_can),
    'company', jsonb_build_object('per_can', company_per_can))
  from public.platform_pricing;
$$;

-- Admin: prices (old keys still accepted).
create or replace function public.admin_update_pricing(p jsonb) returns public.platform_pricing
language plpgsql security definer set search_path = public as $$
declare r public.platform_pricing;
begin
  perform public.require_admin();
  update public.platform_pricing set
    sup_t1_max = coalesce((p ->> 'sup_t1_max')::int, sup_t1_max),
    sup_t1_fee = coalesce((p ->> 'sup_t1_fee')::numeric, sup_t1_fee),
    sup_t2_max = coalesce((p ->> 'sup_t2_max')::int, sup_t2_max),
    sup_t2_fee = coalesce((p ->> 'sup_t2_fee')::numeric, sup_t2_fee),
    sup_t3_per_customer = coalesce((p ->> 'sup_t3_per_customer')::numeric, sup_t3_per_customer),
    sup_store_fee = coalesce((p ->> 'sup_store_fee')::numeric, sup_store_fee),
    sup_company_fee = coalesce((p ->> 'sup_company_fee')::numeric, sup_company_fee),
    home_t1_free = coalesce((p ->> 'home_t1_free')::int, home_t1_free),
    home_t1_fee = coalesce((p ->> 'home_t1_fee')::numeric, home_t1_fee),
    home_t2_free = coalesce((p ->> 'home_t2_free')::int, home_t2_free),
    home_t2_fee = coalesce((p ->> 'home_t2_fee')::numeric, home_t2_fee),
    home_t3_free = coalesce((p ->> 'home_t3_free')::int, home_t3_free),
    home_t3_fee = coalesce((p ->> 'home_t3_fee')::numeric, home_t3_fee),
    store_base_cans = coalesce((p ->> 'store_base_cans')::int, store_base_cans),
    store_base_fee = coalesce((p ->> 'store_base_fee')::numeric, store_base_fee),
    store_per_can = coalesce((p ->> 'store_per_can')::numeric, store_per_can),
    company_per_can = coalesce((p ->> 'company_per_can')::numeric, company_per_can),
    fees_enabled = coalesce((p ->> 'fees_enabled')::boolean, fees_enabled),
    owner_upi_id = case when p ? 'owner_upi_id' then nullif(trim(p ->> 'owner_upi_id'), '') else owner_upi_id end,
    owner_payee_name = case when p ? 'owner_payee_name' then nullif(trim(p ->> 'owner_payee_name'), '') else owner_payee_name end,
    updated_at = now(), updated_by = auth.uid()
  where id
  returning * into r;
  if r.sup_t2_max <= r.sup_t1_max then
    raise exception 'Plan 2 must start above plan 1' using errcode = '22023';
  end if;
  perform public.write_audit('platform.pricing_updated', 'platform_pricing', null, null, p);
  return r;
end $$;

drop function public.admin_platform_earnings(date);
create or replace function public.admin_platform_earnings(p_month date default null)
returns table (invoice_id uuid, supplier_id uuid, business_name text, month date, subscription_fee numeric, coworkers integer,
               coworker_fee numeric, customer_fees numeric, total numeric, status text, due_date date, paid_at timestamptz,
               payment_reference text, plan smallint, home_customers integer, stores integer, store_fee numeric,
               companies integer, company_fee numeric)
language sql stable security definer set search_path = public as $$
  select pi.id, s.id, s.business_name, pi.month, pi.subscription_fee, pi.coworkers, pi.coworker_fee, pi.customer_fees,
         pi.total, pi.status, pi.due_date, pi.paid_at, pi.payment_reference, pi.plan, pi.home_customers, pi.stores,
         pi.store_fee, pi.companies, pi.company_fee
  from public.platform_invoices pi join public.suppliers s on s.id = pi.supplier_id
  where public.is_admin() and (p_month is null or pi.month = date_trunc('month', p_month)::date)
  order by pi.month desc, s.business_name;
$$;

-- Admin: customer fee totals for a month.
create or replace function public.admin_customer_fee_summary(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_admin();
  return (select jsonb_build_object(
      'bills', count(*), 'billed', coalesce(sum(amount), 0),
      'paid', coalesce(sum(amount) filter (where status = 'paid'), 0),
      'unpaid', coalesce(sum(amount) filter (where status = 'unpaid'), 0))
    from public.customer_fee_bills where p_month is null or month = date_trunc('month', p_month)::date);
end $$;

-- Admin: create / refresh bills now (suppliers and customers).
create or replace function public.admin_generate_platform_invoices(p_month date) returns integer
language plpgsql security definer set search_path = public as $$
declare s record; n integer := 0;
begin
  perform public.require_admin();
  for s in select id from public.suppliers where status = 'active' loop
    perform public.generate_platform_invoice(s.id, p_month);
    n := n + 1;
  end loop;
  for s in select id from public.customers where status = 'active' and account_id is not null loop
    perform public.generate_customer_fee_bill(s.id, p_month);
  end loop;
  return n;
end $$;

-- Online payments now cover customer fee bills too.
alter table public.platform_payments
  alter column platform_invoice_id drop not null,
  alter column supplier_id drop not null,
  add column customer_fee_bill_id uuid references public.customer_fee_bills (id) on delete restrict,
  add constraint platform_payments_target_ck check (num_nonnulls(platform_invoice_id, customer_fee_bill_id) = 1);
create index platform_payments_fee_bill_idx on public.platform_payments (customer_fee_bill_id);
drop policy platform_payments_select on public.platform_payments;
create policy platform_payments_select on public.platform_payments for select to authenticated using (
  supplier_id = public.my_manager_supplier_id() or public.is_admin()
  or customer_fee_bill_id in (select id from public.customer_fee_bills where customer_id in (select public.my_billing_customer_ids()))
);

create or replace function public.start_customer_fee_payment(p_bill_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  b public.customer_fee_bills;
  c public.customers;
  p public.profiles;
begin
  select * into b from public.customer_fee_bills where id = p_bill_id and customer_id in (select public.my_billing_customer_ids());
  if b.id is null then
    raise exception 'Bill not found' using errcode = 'P0002';
  end if;
  if b.status <> 'unpaid' or b.amount <= 0 then
    raise exception 'This bill is already settled' using errcode = '22023';
  end if;
  select * into c from public.customers where id = b.customer_id;
  select * into p from public.profiles where id = auth.uid();
  return jsonb_build_object('bill_id', b.id, 'bill_number', b.bill_number, 'amount', b.amount,
    'customer_id', c.id, 'name', coalesce(p.full_name, c.customer_name), 'phone', coalesce(p.phone, c.phone),
    'email', p.email, 'user_id', auth.uid());
end $$;

create or replace function public.record_customer_fee_order(p_bill_id uuid, p_order_id text, p_amount numeric, p_user uuid)
returns public.platform_payments
language plpgsql security definer set search_path = public as $$
declare pp public.platform_payments;
begin
  insert into public.platform_payments (customer_fee_bill_id, order_id, amount, created_by)
  values (p_bill_id, p_order_id, round(p_amount, 2), p_user) returning * into pp;
  return pp;
end $$;

-- Gateway confirmed the order is paid: settle the bill (idempotent).
create or replace function public.finalize_platform_payment(p_order_id text, p_paid_amount numeric, p_gateway_payment_id text default null)
returns public.platform_payments
language plpgsql security definer set search_path = public as $$
declare
  pp public.platform_payments;
  s public.suppliers;
  b public.customer_fee_bills;
  a record;
  v_ref text := left('Cashfree ' || coalesce(p_gateway_payment_id, p_order_id), 120);
begin
  select * into pp from public.platform_payments where order_id = p_order_id for update;
  if pp.id is null then
    raise exception 'Unknown order' using errcode = 'P0002';
  end if;
  if pp.status = 'paid' then
    return pp;
  end if;
  if round(p_paid_amount, 2) < pp.amount then
    raise exception 'Paid amount % is less than the bill %', p_paid_amount, pp.amount using errcode = '22023';
  end if;
  update public.platform_payments set status = 'paid', paid_at = now(), gateway_payment_id = p_gateway_payment_id
  where id = pp.id returning * into pp;

  if pp.customer_fee_bill_id is not null then
    update public.customer_fee_bills set status = 'paid', paid_at = now(), payment_reference = v_ref
    where id = pp.customer_fee_bill_id and status = 'unpaid' returning * into b;
    perform public.notify(pp.created_by, 'payment_received', 'success', 'Waterdrop fee paid',
      format('Thank you! ₹%s received for your Waterdrop fee.', to_char(pp.amount, 'FM999999990.00')),
      '/app/waterdrop-fee', jsonb_build_object('platform_payment_id', pp.id), 'fee-paid:' || pp.id);
    perform public.write_audit('platform.fee_payment_received', 'platform_payment', pp.id, null,
      jsonb_build_object('amount', pp.amount, 'order_id', pp.order_id, 'bill_id', pp.customer_fee_bill_id));
    return pp;
  end if;

  update public.platform_invoices set status = 'paid', paid_at = now(), payment_reference = v_ref
  where id = pp.platform_invoice_id and status = 'unpaid';
  select * into s from public.suppliers where id = pp.supplier_id;
  perform public.notify(s.owner_id, 'payment_received', 'success', 'Waterdrop bill paid',
    format('Thank you! ₹%s received for your Waterdrop bill.', to_char(pp.amount, 'FM999999990.00')),
    '/supplier/waterdrop-bill', jsonb_build_object('platform_payment_id', pp.id), 'platform-paid:' || pp.id);
  for a in select id from public.profiles where role = 'admin' loop
    perform public.notify(a.id, 'payment_received', 'success', 'Supplier paid the Waterdrop bill',
      format('%s paid ₹%s (Cashfree).', s.business_name, to_char(pp.amount, 'FM999999990.00')),
      '/admin/earnings', jsonb_build_object('platform_payment_id', pp.id), 'platform-paid-admin:' || pp.id || ':' || a.id);
  end loop;
  perform public.write_audit('platform.payment_received', 'platform_payment', pp.id, pp.supplier_id,
    jsonb_build_object('amount', pp.amount, 'order_id', pp.order_id, 'gateway_payment_id', p_gateway_payment_id));
  return pp;
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.my_platform_summary()', 'public.my_waterdrop_fee()', 'public.admin_update_pricing(jsonb)',
    'public.admin_platform_earnings(date)', 'public.admin_customer_fee_summary(date)',
    'public.admin_generate_platform_invoices(date)', 'public.start_customer_fee_payment(uuid)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array[
    'public.branch_platform_fee(uuid, date)', 'public.supplier_plan_for(uuid, date)', 'public.customer_fee_for(uuid, date)',
    'public.generate_customer_fee_bill(uuid, date)', 'public.generate_platform_invoice(uuid, date)',
    'public.run_platform_billing(date)', 'public.record_customer_fee_order(uuid, text, numeric, uuid)',
    'public.finalize_platform_payment(text, numeric, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
  execute 'revoke execute on function public.public_plans() from public';
  execute 'grant execute on function public.public_plans() to anon, authenticated, service_role';
end $$;
