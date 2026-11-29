-- Bill calendar (billing day 1, pay by the 10th):
--   day 1 bill + reminder · day 5, 9, 10 reminders if unpaid · day 11–12 overdue (customer + supplier told)
--   day 13 ordering is paused ("payment hold") until the bill is paid, or the supplier gives "pay later".
-- The unpaid amount is already carried into next month's bill as previous balance.

alter table public.customers add column payment_hold_at timestamptz;
alter table public.customers add column payment_hold_invoice_id uuid references public.invoices (id);
alter table public.invoices add column pay_later_at timestamptz;
alter table public.invoices add column pay_later_by uuid references public.profiles (id);

-- Pay by the 10th (was the 11th) for suppliers still on the default.
alter table public.supplier_settings alter column billing_due_days set default 9;
update public.supplier_settings set billing_due_days = 9 where billing_due_days = 10;

-- A customer on payment hold cannot place orders (their supplier still can).
create or replace function public.orders_payment_hold_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_hold timestamptz; v_due numeric;
begin
  if new.supplier_id = public.my_supplier_id() then
    return new;
  end if;
  select payment_hold_at into v_hold from public.customers where id = public.head_customer_id(new.customer_id);
  if v_hold is not null then
    v_due := greatest(public.customer_balance(new.customer_id), 0);
    raise exception 'Your water bill of ₹% is unpaid. Please pay it to order again.', to_char(v_due, 'FM999999990.00')
      using errcode = '42501';
  end if;
  return new;
end $$;
create trigger orders_payment_hold_guard before insert on public.orders
  for each row execute function public.orders_payment_hold_guard();

-- Put a billing group on hold / take it off hold.
create or replace function public.set_payment_hold(p_head uuid, p_invoice_id uuid) returns void
language sql security definer set search_path = public as $$
  update public.customers set
    payment_hold_at = case when p_invoice_id is null then null else coalesce(payment_hold_at, now()) end,
    payment_hold_invoice_id = p_invoice_id
  where id in (select public.billing_group(p_head));
$$;

-- Lift the hold as soon as everything billed is paid.
create or replace function public.release_payment_hold(p_customer_id uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_head uuid := public.head_customer_id(p_customer_id);
  c public.customers;
  v_owner uuid;
begin
  select * into c from public.customers where id = v_head;
  if c.payment_hold_at is null or public.customer_balance(v_head) > 0.009 then
    return false;
  end if;
  perform public.set_payment_hold(v_head, null);
  perform public.notify_customer(v_head, 'billing', 'payment_received', 'info', 'Thank you! You can order again',
    'Your water bill is paid. Ordering is open again.', '/app', jsonb_build_object('customer_id', v_head));
  select owner_id into v_owner from public.suppliers where id = c.supplier_id;
  perform public.notify(v_owner, 'payment_received', 'info', format('%s paid their bill', c.customer_name),
    format('%s paid. Their ordering is open again.', c.customer_name),
    '/supplier/customers/' || v_head, jsonb_build_object('customer_id', v_head));
  perform public.write_audit('customer.payment_hold_released', 'customer', v_head, c.supplier_id, '{}'::jsonb);
  return true;
end $$;

create or replace function public.payments_release_hold() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'credit_notes' then
    perform public.release_payment_hold(new.customer_id);
  elsif new.status = 'succeeded' then
    perform public.release_payment_hold(new.customer_id);
  end if;
  return new;
end $$;
create trigger payments_release_hold after insert or update of status on public.payments
  for each row execute function public.payments_release_hold();
create trigger credit_notes_release_hold after insert on public.credit_notes
  for each row execute function public.payments_release_hold();

-- Supplier: "Pay later — add to next month's bill". Opens ordering again; no more reminders for this bill.
create or replace function public.grant_pay_later(p_customer_id uuid) returns public.invoices
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  v_head uuid := public.head_customer_id(p_customer_id);
  c public.customers;
  i public.invoices;
begin
  select * into c from public.customers where id = v_head;
  if v_sid is null or c.id is null or c.supplier_id <> v_sid then
    raise exception 'Only the owner or a manager of this supplier can do this' using errcode = '42501';
  end if;
  select * into i from public.invoices
   where customer_id = v_head and superseded_by is null and status <> 'paid'
   order by generated_at desc limit 1;
  if i.id is null then
    raise exception 'No unpaid bill for this customer' using errcode = 'P0002';
  end if;
  update public.invoices set pay_later_at = now(), pay_later_by = auth.uid() where id = i.id returning * into i;
  perform public.set_payment_hold(v_head, null);
  perform public.notify_customer(v_head, 'billing', 'account', 'info', 'You can pay next month',
    format('Your supplier moved ₹%s to next month''s bill. You can order again.',
           to_char(i.amount_due - i.amount_paid, 'FM999999990.00')),
    '/app/bills', jsonb_build_object('invoice_id', i.id));
  perform public.write_audit('invoice.pay_later', 'invoice', i.id, c.supplier_id,
    jsonb_build_object('customer_id', v_head, 'amount', i.amount_due - i.amount_paid));
  return i;
end $$;

-- Daily 9 AM: bill reminders, overdue notices and the day-13 payment hold.
create or replace function public.process_payment_reminders(p_today date default current_date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  r record;
  v_inv public.invoices;
  c public.customers;
  v_owner uuid;
  v_left text;
  v_days integer;
  v_due integer := 0;
  v_overdue integer := 0;
  v_held integer := 0;
  v_job bigint := public.start_job('payment_reminders', p_today::text);
begin
  for r in select inv.id from public.invoices inv where inv.superseded_by is null and inv.status <> 'paid' loop
    v_inv := public.refresh_invoice_status(r.id, p_today);
    if v_inv.status = 'paid' then
      perform public.release_payment_hold(v_inv.customer_id);
      continue;
    end if;
    if v_inv.pay_later_at is not null then
      continue;  -- supplier moved it to next month
    end if;
    select * into c from public.customers where id = v_inv.customer_id;
    v_left := to_char(v_inv.amount_due - v_inv.amount_paid, 'FM999999990.00');
    v_days := p_today - v_inv.due_date;  -- 0 = last day to pay
    if v_days in (-5, -1, 0) then
      if public.notify_customer(c.id, 'billing', 'payment_due', 'warning',
           case when v_days = 0 then 'Last day to pay your water bill' else 'Water bill reminder' end,
           format('Bill %s: ₹%s to pay by %s.', v_inv.invoice_number, v_left, to_char(v_inv.due_date, 'DD Mon')),
           '/app/bills', jsonb_build_object('invoice_id', v_inv.id), 'due:' || v_inv.id || ':' || v_days) is not null then
        v_due := v_due + 1;
      end if;
    elsif v_days in (1, 2) then
      if public.notify_customer(c.id, 'billing', 'payment_overdue', 'critical', 'Water bill overdue',
           format('Bill %s: ₹%s was due on %s. Pay by %s to keep ordering water.', v_inv.invoice_number, v_left,
                  to_char(v_inv.due_date, 'DD Mon'), to_char(v_inv.due_date + 2, 'DD Mon')),
           '/app/bills', jsonb_build_object('invoice_id', v_inv.id), 'overdue:' || v_inv.id || ':' || v_days) is not null then
        v_overdue := v_overdue + 1;
      end if;
      if v_days = 1 then
        select owner_id into v_owner from public.suppliers where id = c.supplier_id;
        perform public.notify(v_owner, 'payment_overdue', 'warning', format('%s has not paid', c.customer_name),
          format('%s has not paid ₹%s (due %s). Please call them. Ordering pauses on %s.', c.customer_name, v_left,
                 to_char(v_inv.due_date, 'DD Mon'), to_char(v_inv.due_date + 3, 'DD Mon')),
          '/supplier/customers/' || c.id, jsonb_build_object('customer_id', c.id, 'invoice_id', v_inv.id),
          'sup-overdue:' || v_inv.id);
      end if;
    elsif v_days >= 3 and c.payment_hold_at is null then
      perform public.set_payment_hold(c.id, v_inv.id);
      v_held := v_held + 1;
      perform public.notify_customer(c.id, 'billing', 'payment_overdue', 'critical', 'Ordering paused: bill unpaid',
        format('Your water bill of ₹%s is unpaid. Pay it to order water again.', v_left),
        '/app/bills', jsonb_build_object('invoice_id', v_inv.id), 'hold:' || v_inv.id);
      select owner_id into v_owner from public.suppliers where id = c.supplier_id;
      perform public.notify(v_owner, 'payment_overdue', 'critical', format('%s is blocked: bill unpaid', c.customer_name),
        format('%s still owes ₹%s, so they cannot order. If they will pay next month, open them and tap "Pay later".',
               c.customer_name, v_left),
        '/supplier/customers/' || c.id, jsonb_build_object('customer_id', c.id, 'invoice_id', v_inv.id),
        'sup-hold:' || v_inv.id);
    end if;
  end loop;
  if v_job is not null then
    perform public.finish_job(v_job, jsonb_build_object('due', v_due, 'overdue', v_overdue, 'held', v_held));
  end if;
  return jsonb_build_object('due_reminders', v_due, 'overdue_reminders', v_overdue, 'held', v_held);
end $$;
