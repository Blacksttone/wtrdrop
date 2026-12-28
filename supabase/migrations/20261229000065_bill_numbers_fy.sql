-- Bill numbers that start again at 001 every financial year (April–March), like a paper bill book.
--   Water bills from a supplier:   <short name>-001-26/27   (e.g. TW-001-26/27 for "Tamil water")
--   Bills from Waterdrop itself:   WD-001-26/27              (supplier Waterdrop bills and customer app-fee bills share one series)
-- At most 16 characters (GST rule): short name up to 6 letters. A supplier with a GSTIN on their billing details
-- gets a TAX INVOICE with CGST/SGST; without one, a plain bill. Existing bills are renumbered in the same order.

-- 26/27 for any date from 1 Apr 2026 to 31 Mar 2027.
create or replace function public.fy_label(p_date date) returns text
language sql immutable set search_path = public as $$
  select lpad((y % 100)::text, 2, '0') || '/' || lpad(((y + 1) % 100)::text, 2, '0')
  from (select extract(year from p_date)::int - case when extract(month from p_date) < 4 then 1 else 0 end as y) t;
$$;

-- One running counter per bill series and financial year.
create table public.bill_counters (
  series text not null,
  fy text not null,
  seq integer not null check (seq >= 0),
  primary key (series, fy)
);
alter table public.bill_counters enable row level security;
revoke all on public.bill_counters from public, anon, authenticated;

create or replace function public.format_bill_number(p_prefix text, p_seq integer, p_fy text) returns text
language sql immutable set search_path = public as $$
  select p_prefix || '-' || case when p_seq < 1000 then lpad(p_seq::text, 3, '0') else p_seq::text end || '-' || p_fy;
$$;

-- Next number in a series; the row lock keeps two bills from getting the same number.
create or replace function public.next_bill_number(p_series text, p_prefix text, p_date date) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_fy text := public.fy_label(p_date);
  v_seq integer;
begin
  insert into public.bill_counters (series, fy, seq) values (p_series, v_fy, 1)
  on conflict (series, fy) do update set seq = public.bill_counters.seq + 1
  returning seq into v_seq;
  return public.format_bill_number(p_prefix, v_seq, v_fy);
end $$;
revoke execute on function public.next_bill_number(text, text, date) from public, anon, authenticated;
grant execute on function public.next_bill_number(text, text, date) to service_role;

-- Short name from the business name: "Tamil water" -> TW (letters and digits, up to 6).
create or replace function public.bill_prefix_for(p_name text) returns text
language sql immutable set search_path = public as $$
  select coalesce(nullif(left(upper(string_agg(left(w, 1), '' order by n)), 6), ''), 'S')
  from regexp_split_to_table(regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9]+', ' ', 'g'), ' ') with ordinality as t(w, n)
  where w <> '';
$$;

-- New suppliers get their short name automatically (they can change it in Settings).
create or replace function public.tg_supplier_settings_bill_prefix() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.invoice_prefix is null or new.invoice_prefix = 'WD' then
    new.invoice_prefix := public.bill_prefix_for((select business_name from public.suppliers where id = new.supplier_id));
  end if;
  return new;
end $$;
create trigger supplier_settings_bill_prefix before insert on public.supplier_settings
  for each row execute function public.tg_supplier_settings_bill_prefix();

update public.supplier_settings st set invoice_prefix = public.bill_prefix_for(s.business_name)
from public.suppliers s where s.id = st.supplier_id and st.invoice_prefix = 'WD';
update public.supplier_settings set invoice_prefix = left(invoice_prefix, 6) where length(invoice_prefix) > 6;
alter table public.supplier_settings drop constraint supplier_settings_invoice_prefix_check;
alter table public.supplier_settings add constraint supplier_settings_invoice_prefix_check check (invoice_prefix ~ '^[A-Z0-9]{1,6}$');

-- Two suppliers may both be "TW": numbers are unique per supplier.
alter table public.invoices drop constraint invoices_invoice_number_key;
alter table public.invoices add constraint invoices_supplier_number_uq unique (supplier_id, invoice_number);

create or replace function public.generate_invoice_for_customer(
  p_customer_id uuid, p_period_start date, p_period_end date, p_invoice_date date default current_date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  c public.customers;
  sup public.suppliers;
  st public.supplier_settings;
  prev public.invoices;
  v_existing uuid;
  v_inv uuid;
  v_number text;
  v_qty integer;
  v_subtotal numeric;
  v_tax numeric;
  v_payments numeric;
  v_credits numeric;
  v_prev_balance numeric;
  v_due numeric;
  v_items integer;
  v_now timestamptz;
  v_multi boolean;
  v_fee numeric;
  v_fee_month date;
begin
  if p_period_end < p_period_start then
    raise exception 'Invalid billing period' using errcode = '22023';
  end if;
  -- Lock the customer: serializes billing with payments/credits for this account.
  select * into c from public.customers where id = p_customer_id for update;
  if c.id is null then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
  -- Branches that bill to a head branch appear on the head branch's combined bill.
  if c.bill_to_customer_id is not null then
    return null;
  end if;
  v_multi := exists (select 1 from public.customers where bill_to_customer_id = c.id);

  select id into v_existing from public.invoices
   where customer_id = c.id and billing_period_start = p_period_start and billing_period_end = p_period_end;
  if v_existing is not null then
    return v_existing;   -- idempotent re-run
  end if;

  select * into sup from public.suppliers where id = c.supplier_id;
  select * into st from public.supplier_settings where supplier_id = c.supplier_id for update;
  select * into prev from public.invoices where customer_id = c.id order by generated_at desc limit 1;

  create temporary table if not exists _wd_items (
    delivery_id uuid, adjustment_id uuid, item_date date, description text, quantity integer, unit_price numeric, amount numeric,
    fee_customer_id uuid, fee_month date, product_sale_id uuid
  ) on commit drop;
  truncate _wd_items;

  insert into _wd_items
  select d.id, null, d.delivery_date,
         case when v_multi then coalesce(b.branch_name, b.customer_name) || ' – ' else '' end ||
         format('Water cans delivered (confirmed %s of %s expected)', d.confirmed_quantity, d.expected_quantity),
         d.confirmed_quantity, d.unit_price, round(d.confirmed_quantity * d.unit_price, 2), null, null
  from public.deliveries d join public.customers b on b.id = d.customer_id
  where (b.id = c.id or b.bill_to_customer_id = c.id) and d.status = 'confirmed' and d.delivery_date <= p_period_end
    and not exists (select 1 from public.invoice_items ii where ii.delivery_id = d.id);

  insert into _wd_items
  select null, a.id, (a.created_at at time zone c.timezone)::date,
         case when v_multi then coalesce(b.branch_name, b.customer_name) || ' – ' else '' end ||
         format('Delivery correction: %s', a.reason), a.delta, a.unit_price, round(a.delta * a.unit_price, 2), null, null
  from public.delivery_adjustments a join public.customers b on b.id = a.customer_id
  where (b.id = c.id or b.bill_to_customer_id = c.id) and (a.created_at at time zone c.timezone)::date <= p_period_end
    and not exists (select 1 from public.invoice_items ii where ii.delivery_adjustment_id = a.id);

  -- Waterdrop service fee: one line per branch for the billed month (first month free).
  v_fee_month := date_trunc('month', p_period_end)::date;
  insert into _wd_items
  select null, null, v_fee_month,
         case when v_multi then coalesce(b.branch_name, b.customer_name) || ' – ' else '' end ||
         'Waterdrop service fee – ' || to_char(v_fee_month, 'Mon YYYY'),
         1, f.fee, f.fee, b.id, v_fee_month
  from public.customers b
  cross join lateral (select public.branch_platform_fee(b.id, v_fee_month) as fee) f
  where (b.id = c.id or b.bill_to_customer_id = c.id) and f.fee > 0
    and not exists (select 1 from public.invoice_items ii where ii.fee_customer_id = b.id and ii.fee_month = v_fee_month);

  -- Bottle cases handed over (add-on products).
  insert into _wd_items
  select null, null, ps.sale_date,
         case when v_multi then coalesce(b.branch_name, b.customer_name) || ' – ' else '' end || ps.product_name,
         ps.quantity, ps.unit_price, round(ps.quantity * ps.unit_price, 2), null, null, ps.id
  from public.product_sales ps join public.customers b on b.id = ps.customer_id
  where (b.id = c.id or b.bill_to_customer_id = c.id) and ps.sale_date <= p_period_end
    and not exists (select 1 from public.invoice_items ii where ii.product_sale_id = ps.id);

  select count(*), coalesce(sum(quantity) filter (where fee_month is null and product_sale_id is null), 0),
         coalesce(sum(amount) filter (where fee_month is null), 0), coalesce(sum(amount) filter (where fee_month is not null), 0)
    into v_items, v_qty, v_subtotal, v_fee from _wd_items;

  v_now := clock_timestamp();
  v_prev_balance := coalesce(prev.amount_due,
    (select sum(opening_balance) from public.customers where id in (select public.billing_group(c.id))), 0);
  select coalesce(sum(amount), 0) into v_payments from public.payments
   where customer_id in (select public.billing_group(c.id)) and status = 'succeeded'
     and (prev.id is null or received_at > prev.generated_at) and received_at <= v_now;
  select coalesce(sum(amount), 0) into v_credits from public.credit_notes
   where customer_id in (select public.billing_group(c.id)) and (prev.id is null or created_at > prev.generated_at) and created_at <= v_now;

  -- Nothing to bill and nothing carried: skip (safe to re-run later).
  if v_items = 0 and v_prev_balance = 0 and v_payments = 0 and v_credits = 0 then
    return null;
  end if;

  v_tax := round(v_subtotal * st.tax_rate / 100, 2);
  v_due := round(v_prev_balance + v_subtotal + v_tax + v_fee - v_payments - v_credits, 2);

  -- Bill number: <short name>-001-26/27, starting again at 001 every financial year (April–March).
  v_number := public.next_bill_number('supplier:' || c.supplier_id, st.invoice_prefix, p_invoice_date);

  insert into public.invoices (supplier_id, customer_id, invoice_number, invoice_date, billing_period_start,
    billing_period_end, total_quantity, subtotal, tax_rate, tax_amount, current_charges, previous_balance,
    payments_received, credits, amount_due, due_date, status, supplier_snapshot, customer_snapshot, generated_at, platform_fee)
  values (c.supplier_id, c.id, v_number, p_invoice_date, p_period_start, p_period_end, v_qty, v_subtotal,
    st.tax_rate, v_tax, v_subtotal + v_tax + v_fee, v_prev_balance, v_payments, v_credits, v_due,
    p_invoice_date + st.billing_due_days,
    case when v_due <= 0 then 'paid'::public.invoice_status else 'unpaid'::public.invoice_status end,
    jsonb_build_object('business_name', sup.business_name, 'owner_name', sup.owner_name, 'address', sup.address,
                       'phone', sup.phone, 'email', sup.email, 'logo_url', sup.logo_url, 'billing_info', sup.billing_info,
                       'business_code', sup.business_code, 'tax_label', st.tax_label),
    jsonb_build_object('customer_name', coalesce((select name from public.customer_accounts where id = c.account_id), c.customer_name),
                       'address', c.address, 'phone', c.phone, 'branch_name', c.branch_name, 'gstin', c.gstin,
                       'branches', (select jsonb_agg(coalesce(x.branch_name, x.customer_name) order by x.created_at)
                                    from public.customers x where x.id = c.id or x.bill_to_customer_id = c.id)),
    v_now, v_fee)
  returning id into v_inv;

  insert into public.invoice_items (invoice_id, delivery_id, delivery_adjustment_id, item_date, description, quantity, unit_price, amount,
                                    fee_customer_id, fee_month, product_sale_id)
  select v_inv, delivery_id, adjustment_id, item_date, description, quantity, unit_price, amount, fee_customer_id, fee_month, product_sale_id
  from _wd_items order by item_date, description;

  if prev.id is not null then
    update public.invoices set superseded_by = v_inv where id = prev.id;
    perform public.refresh_invoice_status(prev.id);
  end if;

  perform public.notify_customer(c.id, 'billing', 'bill_generated', 'info', 'Your monthly water bill is ready',
    format('Bill %s for %s – %s: %s cans. Amount due ₹%s by %s.', v_number, to_char(p_period_start, 'DD Mon'),
           to_char(p_period_end, 'DD Mon YYYY'), v_qty, to_char(v_due, 'FM999999990.00'),
           to_char(p_invoice_date + st.billing_due_days, 'DD Mon')),
    '/app/bills', jsonb_build_object('invoice_id', v_inv), 'bill:' || v_inv);
  update public.invoices set notified_at = now() where id = v_inv;
  perform public.write_audit('invoice.generated', 'invoice', v_inv, c.supplier_id,
    jsonb_build_object('number', v_number, 'amount_due', v_due, 'quantity', v_qty));
  return v_inv;
end $$;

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
  values (s.id, coalesce(pi.invoice_number, public.next_bill_number('waterdrop', 'WD', (now() at time zone 'Asia/Kolkata')::date)), v_month, (p ->> 'base_fee')::numeric, 0, 0,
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
          coalesce(b.bill_number, public.next_bill_number('waterdrop', 'WD', (now() at time zone 'Asia/Kolkata')::date)),
          v_month, f ->> 'account_type', (f ->> 'supplier_plan')::int, (f ->> 'cans')::int, (f ->> 'free_cans')::int,
          (f ->> 'amount')::numeric, (v_month + interval '1 month')::date + 9)
  on conflict (customer_id, month) do update set
    account_type = excluded.account_type, supplier_plan = excluded.supplier_plan, cans = excluded.cans,
    free_cans = excluded.free_cans, amount = excluded.amount, generated_at = now()
  returning * into b;
  return b;
end $$;

-- Renumber existing bills in the order they were made, per financial year.
alter table public.invoices disable trigger invoices_guard;
with n as (
  select i.id, i.supplier_id, public.fy_label(i.invoice_date) fy,
         row_number() over (partition by i.supplier_id, public.fy_label(i.invoice_date) order by i.invoice_date, i.generated_at, i.id) seq
  from public.invoices i
)
update public.invoices i set invoice_number = public.format_bill_number(st.invoice_prefix, n.seq::int, n.fy)
from n join public.supplier_settings st on st.supplier_id = n.supplier_id
where i.id = n.id;
alter table public.invoices enable trigger invoices_guard;

insert into public.bill_counters (series, fy, seq)
select 'supplier:' || supplier_id, public.fy_label(invoice_date), count(*) from public.invoices group by 1, 2;

with w as (
  select 'p' k, id, generated_at, month from public.platform_invoices
  union all
  select 'f', id, generated_at, month from public.customer_fee_bills
), n as (
  select k, id, public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) fy,
         row_number() over (partition by public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) order by generated_at, month, k, id) seq
  from w
)
update public.platform_invoices p set invoice_number = public.format_bill_number('WD', n.seq::int, n.fy)
from n where n.k = 'p' and n.id = p.id;
with w as (
  select 'p' k, id, generated_at, month from public.platform_invoices
  union all
  select 'f', id, generated_at, month from public.customer_fee_bills
), n as (
  select k, id, public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) fy,
         row_number() over (partition by public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) order by generated_at, month, k, id) seq
  from w
)
update public.customer_fee_bills f set bill_number = public.format_bill_number('WD', n.seq::int, n.fy)
from n where n.k = 'f' and n.id = f.id;

insert into public.bill_counters (series, fy, seq)
select 'waterdrop', fy, count(*) from (
  select public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) fy from public.platform_invoices
  union all
  select public.fy_label((generated_at at time zone 'Asia/Kolkata')::date) from public.customer_fee_bills
) t group by fy;
