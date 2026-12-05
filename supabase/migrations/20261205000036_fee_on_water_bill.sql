-- =====================================================================
-- Waterdrop — the customer's app fee goes back on the monthly water bill.
--  * The bill made on the 1st carries the cans AND the Waterdrop fee for
--    that month (new plans: free cans for homes, stores/companies by cans),
--    so the customer pays the supplier once.
--  * The supplier's own Waterdrop bill shows two parts: their plan fee and
--    the app fees they collected on customer bills issued that month.
--  * Separate customer fee bills are no longer created.
-- =====================================================================

create or replace function public.branch_platform_fee(p_customer_id uuid, p_month date) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((public.customer_fee_for(p_customer_id, p_month) ->> 'amount')::numeric, 0);
$$;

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
  -- App fees on this supplier's customer bills issued in the month (collected by the supplier).
  select coalesce(sum(platform_fee), 0) into v_cust from public.invoices
  where supplier_id = s.id and date_trunc('month', invoice_date)::date = v_month;
  v_total := round((p ->> 'total')::numeric + v_cust, 2);
  insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, coworkers, coworker_fee,
                                        customer_fees, customer_fees_settled_online, total, status, due_date,
                                        plan, home_customers, stores, store_fee, companies, company_fee)
  values (s.id, 'WDP-' || s.business_code || '-' || to_char(v_month, 'YYYYMM'), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          v_cust, 0, v_total, case when v_total <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int, (p ->> 'store_fee')::numeric,
          (p ->> 'companies')::int, (p ->> 'company_fee')::numeric)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = excluded.customer_fees,
    customer_fees_settled_online = 0, total = excluded.total, status = excluded.status, plan = excluded.plan,
    home_customers = excluded.home_customers, stores = excluded.stores, store_fee = excluded.store_fee,
    companies = excluded.companies, company_fee = excluded.company_fee, generated_at = now()
  returning * into pi;
  return pi;
end $$;

create or replace function public.run_platform_billing(p_as_of date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_month date := (date_trunc('month', coalesce(p_as_of, (now() at time zone 'Asia/Kolkata')::date)) - interval '1 month')::date;
  s record;
  pi public.platform_invoices;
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
  return n;
end $$;

create or replace function public.admin_generate_platform_invoices(p_month date) returns integer
language plpgsql security definer set search_path = public as $$
declare s record; n integer := 0;
begin
  perform public.require_admin();
  for s in select id from public.suppliers where status = 'active' loop
    perform public.generate_platform_invoice(s.id, p_month);
    n := n + 1;
  end loop;
  return n;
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
    'prices', jsonb_build_object('t1_max', pr.sup_t1_max, 't1_fee', pr.sup_t1_fee, 't2_max', pr.sup_t2_max, 't2_fee', pr.sup_t2_fee,
                                 't3_per_customer', pr.sup_t3_per_customer, 'store', pr.sup_store_fee, 'company', pr.sup_company_fee),
    'pay_to', jsonb_build_object('upi_id', pr.owner_upi_id, 'name', pr.owner_payee_name),
    'unpaid_total', (select coalesce(sum(total), 0) from public.platform_invoices where supplier_id = v_sid and status = 'unpaid')
  );
end $$;
