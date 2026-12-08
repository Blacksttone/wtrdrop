-- =====================================================================
-- Waterdrop — customers pay the water bill online (Cashfree Easy Split).
-- One payment: the supplier's share goes straight to the supplier's bank
-- (Cashfree vendor), the Waterdrop app fee stays with Waterdrop.
-- App fees settled this way are taken off the supplier's Waterdrop bill.
-- Bank details are never stored here: they go straight to Cashfree.
-- =====================================================================

alter table public.suppliers
  add column cashfree_vendor_id text unique check (cashfree_vendor_id is null or cashfree_vendor_id ~ '^[A-Za-z0-9_-]{3,50}$'),
  add column cashfree_vendor_status text,
  add column cashfree_vendor_updated_at timestamptz;

-- Only the backend (Edge Functions) may link a supplier to a Cashfree vendor.
create or replace function public.tg_guard_supplier_vendor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.cashfree_vendor_id is distinct from old.cashfree_vendor_id
      or new.cashfree_vendor_status is distinct from old.cashfree_vendor_status)
     and not public.is_trusted_backend() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger suppliers_guard_vendor before update on public.suppliers
  for each row execute function public.tg_guard_supplier_vendor();

alter table public.payments add column platform_fee_share numeric(12,2) not null default 0 check (platform_fee_share >= 0);

-- App fees billed to this customer (incl. branches billed to them) not yet paid online.
create or replace function public.unpaid_app_fees(p_customer_id uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select greatest(
    coalesce((select sum(platform_fee) from public.invoices where customer_id = public.head_customer_id(p_customer_id) and superseded_by is null), 0)
    - coalesce((select sum(platform_fee_share) from public.payments
                where customer_id = public.head_customer_id(p_customer_id) and status = 'succeeded'), 0), 0);
$$;

-- Start an online payment (Edge Function, service role): who pays, how it splits.
create or replace function public.start_customer_online_payment(p_customer_id uuid, p_amount numeric, p_order_id text, p_actor uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_head uuid := public.head_customer_id(p_customer_id);
  c public.customers;
  s public.suppliers;
  p public.payments;
  pr public.profiles;
  v_fee numeric;
begin
  select * into c from public.customers where id = v_head;
  select * into s from public.suppliers where id = c.supplier_id;
  if s.cashfree_vendor_id is null or coalesce(s.cashfree_vendor_status, '') not in ('ACTIVE', 'VERIFIED', 'BANK_VALIDATED') then
    raise exception 'Your supplier has not set up online payments yet. Please pay by UPI or cash.' using errcode = '22023';
  end if;
  p := public.create_gateway_payment(v_head, p_amount, 'cashfree', p_order_id, p_actor);
  v_fee := least(public.unpaid_app_fees(v_head), p.amount);
  update public.payments set platform_fee_share = v_fee where id = p.id;
  select * into pr from public.profiles where id = p_actor;
  return jsonb_build_object('payment_id', p.id, 'amount', p.amount, 'vendor_id', s.cashfree_vendor_id,
    'vendor_amount', p.amount - v_fee, 'fee_share', v_fee, 'customer_id', c.id,
    'name', coalesce(pr.full_name, c.customer_name), 'phone', coalesce(pr.phone, c.phone), 'email', pr.email,
    'supplier_name', s.business_name);
end $$;

-- Supplier bill: app fees already paid online (split to Waterdrop) are not charged again.
create or replace function public.generate_platform_invoice(p_supplier_id uuid, p_month date) returns public.platform_invoices
language plpgsql security definer set search_path = public as $$
declare
  s public.suppliers;
  pi public.platform_invoices;
  v_month date := date_trunc('month', p_month)::date;
  p jsonb;
  v_cust numeric;
  v_online numeric;
  v_total numeric;
begin
  select * into s from public.suppliers where id = p_supplier_id;
  if s.id is null then
    raise exception 'Supplier not found' using errcode = 'P0002';
  end if;
  select * into pi from public.platform_invoices where supplier_id = s.id and month = v_month;
  if pi.status in ('paid', 'waived') then
    return pi;
  end if;
  p := public.supplier_plan_for(s.id, v_month);
  select coalesce(sum(platform_fee), 0) into v_cust from public.invoices
  where supplier_id = s.id and date_trunc('month', invoice_date)::date = v_month;
  select coalesce(sum(platform_fee_share), 0) into v_online from public.payments
  where supplier_id = s.id and status = 'succeeded' and gateway = 'cashfree'
    and date_trunc('month', received_at at time zone 'Asia/Kolkata')::date = v_month;
  v_online := least(v_online, v_cust);
  v_total := round((p ->> 'total')::numeric + v_cust - v_online, 2);
  insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, coworkers, coworker_fee,
                                        customer_fees, customer_fees_settled_online, total, status, due_date,
                                        plan, customers, home_customers, stores, store_fee, companies, company_fee)
  values (s.id, 'WDP-' || s.business_code || '-' || to_char(v_month, 'YYYYMM'), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          v_cust, v_online, v_total, case when v_total <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'customers')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int,
          (p ->> 'store_fee')::numeric, (p ->> 'companies')::int, (p ->> 'company_fee')::numeric)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = excluded.customer_fees,
    customer_fees_settled_online = excluded.customer_fees_settled_online, total = excluded.total, status = excluded.status,
    plan = excluded.plan, customers = excluded.customers, home_customers = excluded.home_customers, stores = excluded.stores,
    store_fee = excluded.store_fee, companies = excluded.companies, company_fee = excluded.company_fee, generated_at = now()
  returning * into pi;
  return pi;
end $$;

-- Can this customer pay online right now? (shown in the app)
create or replace function public.customer_online_pay_status(p_customer_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('enabled',
    s.cashfree_vendor_id is not null and coalesce(s.cashfree_vendor_status, '') in ('ACTIVE', 'VERIFIED', 'BANK_VALIDATED'))
  from public.customers c join public.suppliers s on s.id = c.supplier_id
  where c.id = p_customer_id and c.id in (select public.my_billing_customer_ids());
$$;

revoke execute on function public.start_customer_online_payment(uuid, numeric, text, uuid) from public, anon, authenticated;
grant execute on function public.start_customer_online_payment(uuid, numeric, text, uuid) to service_role;
revoke execute on function public.unpaid_app_fees(uuid) from public, anon, authenticated;
grant execute on function public.unpaid_app_fees(uuid) to service_role;
revoke execute on function public.customer_online_pay_status(uuid) from public, anon;
grant execute on function public.customer_online_pay_status(uuid) to authenticated, service_role;
