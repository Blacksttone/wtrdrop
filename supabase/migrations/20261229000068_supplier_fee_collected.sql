-- Supplier Waterdrop bill:
--  * Customer app fees are charged only once the customer has paid that water bill (oldest bills are paid first).
--    Fees from bills still unpaid move to the Waterdrop bill of the month the customer pays.
--  * Pay by the 10th; last date the 15th. Not paid by the 15th: the amount moves onto next month's Waterdrop bill.

alter table public.invoices add column fee_billed_in uuid references public.platform_invoices(id);
alter table public.platform_invoices
  add column carried_forward numeric not null default 0,
  add column carried_into uuid references public.platform_invoices(id);
alter table public.platform_invoices drop constraint platform_invoices_status_check;
alter table public.platform_invoices add constraint platform_invoices_status_check
  check (status = any (array['unpaid'::text, 'paid'::text, 'waived'::text, 'carried'::text]));

-- Has the customer paid everything billed up to and including this bill? (payments clear the oldest bills first)
create or replace function public.invoice_fee_collected(p_invoice_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select coalesce(sum(amount), 0) from public.payments where customer_id in (select public.billing_group(i.customer_id)) and status = 'succeeded')
    + (select coalesce(sum(amount), 0) from public.credit_notes where customer_id in (select public.billing_group(i.customer_id)))
    >= (select coalesce(sum(opening_balance), 0) from public.customers where id in (select public.billing_group(i.customer_id)))
       + (select coalesce(sum(x.current_charges), 0) from public.invoices x where x.customer_id = i.customer_id and x.generated_at <= i.generated_at)
       - 0.005, false)
  from public.invoices i where i.id = p_invoice_id;
$$;
revoke execute on function public.invoice_fee_collected(uuid) from public, anon, authenticated;
grant execute on function public.invoice_fee_collected(uuid) to service_role;

-- Fees already on an existing Waterdrop bill are not charged again.
update public.invoices i set fee_billed_in = p.id
from public.platform_invoices p
where p.supplier_id = i.supplier_id and p.month = date_trunc('month', i.invoice_date)::date and i.fee_billed_in is null;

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
  v_carry numeric;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select * into g from public.waterdrop_gst();
  select * into s from public.suppliers where id = p_supplier_id;
  if s.id is null then
    raise exception 'Supplier not found' using errcode = 'P0002';
  end if;
  select * into pi from public.platform_invoices where supplier_id = s.id and month = v_month;
  if pi.status in ('paid', 'waived', 'carried') then
    return pi;
  end if;
  p := public.supplier_plan_for(s.id, v_month);
  -- App fees only for customer bills the customer has paid, and not on an earlier Waterdrop bill.
  select coalesce(sum(i.platform_fee), 0) into v_cust from public.invoices i
  where i.supplier_id = s.id and i.platform_fee > 0 and (i.fee_billed_in is null or i.fee_billed_in = pi.id)
    and public.invoice_fee_collected(i.id);
  -- Earlier Waterdrop bills not paid by the last date (15th) move onto this bill.
  select coalesce(sum(total), 0) into v_carry from public.platform_invoices
  where supplier_id = s.id and month < v_month and id is distinct from pi.id
    and ((status = 'unpaid' and carried_into is null and due_date + 5 < v_today) or carried_into = pi.id);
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
                                        tax_rate, tax_amount, seller_gstin, carried_forward)
  values (s.id, coalesce(pi.invoice_number, public.next_bill_number('waterdrop', 'WD', (now() at time zone 'Asia/Kolkata')::date)), v_month, (p ->> 'base_fee')::numeric, 0, 0,
          v_cust, v_online, v_total + v_tax + v_carry, case when v_total + v_carry <= 0 then 'waived' else 'unpaid' end, (v_month + interval '1 month')::date + 9,
          (p ->> 'plan')::int, (p ->> 'customers')::int, (p ->> 'home_customers')::int, (p ->> 'stores')::int,
          (p ->> 'store_fee')::numeric, (p ->> 'companies')::int, (p ->> 'company_fee')::numeric,
          case when v_tax > 0 then g.rate else 0 end, v_tax, g.gstin, v_carry)
  on conflict (supplier_id, month) do update set
    subscription_fee = excluded.subscription_fee, coworkers = 0, coworker_fee = 0, customer_fees = excluded.customer_fees,
    customer_fees_settled_online = excluded.customer_fees_settled_online, total = excluded.total, status = excluded.status,
    plan = excluded.plan, customers = excluded.customers, home_customers = excluded.home_customers, stores = excluded.stores,
    store_fee = excluded.store_fee, companies = excluded.companies, company_fee = excluded.company_fee,
    tax_rate = excluded.tax_rate, tax_amount = excluded.tax_amount, seller_gstin = excluded.seller_gstin,
    carried_forward = excluded.carried_forward, generated_at = now()
  returning * into pi;
  update public.invoices i set fee_billed_in = pi.id
  where i.supplier_id = s.id and i.platform_fee > 0 and i.fee_billed_in is null and public.invoice_fee_collected(i.id);
  update public.platform_invoices set status = 'carried', carried_into = pi.id
  where supplier_id = s.id and month < v_month and id <> pi.id and status = 'unpaid' and carried_into is null and due_date + 5 < v_today;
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
  v_wait numeric;
begin
  if v_sid is null then
    raise exception 'Only the owner or a manager can see the Waterdrop bill' using errcode = '42501';
  end if;
  select * into pr from public.platform_pricing;
  p := public.supplier_plan_for(v_sid, v_month);
  -- Paid by customers and not yet on a Waterdrop bill; and still waiting for the customer to pay.
  select coalesce(sum(platform_fee) filter (where public.invoice_fee_collected(id)), 0),
         coalesce(sum(platform_fee) filter (where not public.invoice_fee_collected(id)), 0)
    into v_cust, v_wait
  from public.invoices where supplier_id = v_sid and platform_fee > 0 and fee_billed_in is null;
  return p || jsonb_build_object(
    'month', v_month,
    'customer_fees_so_far', v_cust,
    'customer_fees_waiting', v_wait,
    'estimate', (p ->> 'total')::numeric + v_cust,
    'prices', jsonb_build_object('tiers', pr.sup_tiers, 'top_fee', pr.sup_top_fee, 'extra_per_customer', pr.sup_extra_per_customer),
    'pay_to', jsonb_build_object('upi_id', pr.owner_upi_id, 'name', pr.owner_payee_name),
    'unpaid_total', (select coalesce(sum(total), 0) from public.platform_invoices where supplier_id = v_sid and status = 'unpaid')
  );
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
        format('Waterdrop bill for %s: ₹%s. Pay by %s (last date %s).', to_char(v_month, 'Mon YYYY'), to_char(pi.total, 'FM999999990.00'),
               to_char(pi.due_date, 'DD Mon'), to_char(pi.due_date + 5, 'DD Mon')),
        '/supplier/waterdrop-bill', jsonb_build_object('platform_invoice_id', pi.id), 'platform-bill:' || pi.id);
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;
