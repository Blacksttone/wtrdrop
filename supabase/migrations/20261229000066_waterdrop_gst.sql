-- GST on Waterdrop's own bills (supplier Waterdrop bill, customer app-fee bill), added on top.
-- Nothing changes until a GSTIN is saved in Admin → Business details: then new bills carry
-- 18% GST (CGST + SGST) and show as TAX INVOICE; until then they stay a plain INVOICE.

alter table public.platform_pricing add column waterdrop_gst_rate numeric not null default 18
  check (waterdrop_gst_rate >= 0 and waterdrop_gst_rate <= 28);

-- Waterdrop's GSTIN and the rate to charge (0 while there is no GSTIN).
create or replace function public.waterdrop_gst(out gstin text, out rate numeric)
language sql stable security definer set search_path = public as $$
  select g, case when g is null then 0 else waterdrop_gst_rate end
  from (select nullif(upper(btrim(business_info ->> 'gstin')), '') g, waterdrop_gst_rate from public.platform_pricing where id) t;
$$;
revoke execute on function public.waterdrop_gst() from public, anon, authenticated;
grant execute on function public.waterdrop_gst() to service_role;

alter table public.platform_invoices
  add column tax_rate numeric not null default 0,
  add column tax_amount numeric not null default 0,
  add column seller_gstin text;
alter table public.customer_fee_bills
  add column tax_rate numeric not null default 0,
  add column tax_amount numeric not null default 0,
  add column seller_gstin text;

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
  g record;
  v_tax numeric;
begin
  select * into g from public.waterdrop_gst();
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
  -- GST on top (only once Waterdrop has a GSTIN).
  v_tax := case when v_total > 0 then round(v_total * g.rate / 100, 2) else 0 end;
  insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, coworkers, coworker_fee,
                                        customer_fees, customer_fees_settled_online, total, status, due_date,
                                        plan, customers, home_customers, stores, store_fee, companies, company_fee,
                                        tax_rate, tax_amount, seller_gstin)
  values (s.id, coalesce(pi.invoice_number, public.next_bill_number('waterdrop', 'WD', (now() at time zone 'Asia/Kolkata')::date)), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          v_cust, v_online, v_total + v_tax, case when v_total <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'customers')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int,
          (p ->> 'store_fee')::numeric, (p ->> 'companies')::int, (p ->> 'company_fee')::numeric,
          case when v_tax > 0 then g.rate else 0 end, v_tax, g.gstin)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = excluded.customer_fees,
    customer_fees_settled_online = excluded.customer_fees_settled_online, total = excluded.total, status = excluded.status,
    plan = excluded.plan, customers = excluded.customers, home_customers = excluded.home_customers, stores = excluded.stores,
    store_fee = excluded.store_fee, companies = excluded.companies, company_fee = excluded.company_fee,
    tax_rate = excluded.tax_rate, tax_amount = excluded.tax_amount, seller_gstin = excluded.seller_gstin, generated_at = now()
  returning * into pi;
  return pi;
end $$;

create or replace function public.generate_customer_fee_bill(p_customer_id uuid, p_month date) returns public.customer_fee_bills
language plpgsql security definer set search_path = public as $$
declare
  f jsonb := public.customer_fee_for(p_customer_id, p_month);
  c public.customers;
  b public.customer_fee_bills;
  v_month date := date_trunc('month', p_month)::date;
  g record;
  v_tax numeric;
begin
  select * into g from public.waterdrop_gst();
  select * into b from public.customer_fee_bills where customer_id = p_customer_id and month = v_month;
  if b.status in ('paid', 'waived') then
    return b;
  end if;
  if (f ->> 'amount')::numeric <= 0 then
    delete from public.customer_fee_bills where id = b.id;
    return null;
  end if;
  select * into c from public.customers where id = p_customer_id;
  v_tax := round((f ->> 'amount')::numeric * g.rate / 100, 2);
  insert into public.customer_fee_bills (customer_id, account_id, supplier_id, bill_number, month, account_type, supplier_plan,
                                         cans, free_cans, amount, due_date, tax_rate, tax_amount, seller_gstin)
  values (c.id, c.account_id, c.supplier_id,
          coalesce(b.bill_number, public.next_bill_number('waterdrop', 'WD', (now() at time zone 'Asia/Kolkata')::date)),
          v_month, f ->> 'account_type', (f ->> 'supplier_plan')::int, (f ->> 'cans')::int, (f ->> 'free_cans')::int,
          (f ->> 'amount')::numeric + v_tax, (v_month + interval '1 month')::date + 9,
          case when v_tax > 0 then g.rate else 0 end, v_tax, g.gstin)
  on conflict (customer_id, month) do update set
    account_type = excluded.account_type, supplier_plan = excluded.supplier_plan, cans = excluded.cans,
    free_cans = excluded.free_cans, amount = excluded.amount,
    tax_rate = excluded.tax_rate, tax_amount = excluded.tax_amount, seller_gstin = excluded.seller_gstin, generated_at = now()
  returning * into b;
  return b;
end $$;
