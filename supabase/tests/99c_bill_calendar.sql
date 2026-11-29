-- Bill calendar: reminders 1/5/9/10, overdue 11–12, ordering paused on 13, auto release on payment, pay later
insert into tests.ctx values
  ('sup', tests.create_user('s@bc.in', 'supplier', 'Kannan')),
  ('cust', tests.create_user('c@bc.in', 'customer', 'Priya'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Crystal Cans', 'Kannan', '9000000011', null, '5 Bypass Rd', null, 40);
reset role;
select tests.eq((select billing_due_days from public.supplier_settings limit 1), 9, 'new suppliers: pay within 9 days (1st → 10th)');
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Priya', '9000000012', '3 Race Course Rd', null, tests.supplier_code(), null, 5, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'd', (public.record_delivery((select v from tests.ctx where k = 'c'), 5, 5, (date_trunc('month', current_date) - interval '5 days')::date)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd'), 5);
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.run_my_billing();
reset role;
create temp table _inv as select id, due_date, invoice_date from public.invoices;
select tests.eq((select due_date - invoice_date from _inv), 9, 'due 9 days after the bill (1st → 10th)');

-- Paid nothing: reminders 5 days before, 1 day before and on the due day; none on other days
select public.process_payment_reminders((select due_date - 6 from _inv));
select public.process_payment_reminders((select due_date - 5 from _inv));
select public.process_payment_reminders((select due_date - 5 from _inv));
select public.process_payment_reminders((select due_date - 1 from _inv));
select public.process_payment_reminders((select due_date from _inv));
select tests.eq((select count(*)::int from public.notifications where notification_type = 'payment_due'), 3, 'reminders on day 5, 9 and 10 only, once each');
-- Day 11, 12: overdue to customer; supplier told once
select public.process_payment_reminders((select due_date + 1 from _inv));
select public.process_payment_reminders((select due_date + 2 from _inv));
select tests.eq((select count(*)::int from public.notifications where notification_type = 'payment_overdue'
                 and user_id = (select v from tests.ctx where k = 'cust')), 2, 'overdue notice on day 11 and 12');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'payment_overdue'
                 and user_id = (select v from tests.ctx where k = 'sup')), 1, 'supplier told on day 11 to call');
select tests.eq((select payment_hold_at is null from public.customers where id = (select v from tests.ctx where k = 'c')), true, 'still can order on day 12');
-- Day 13: ordering paused
select public.process_payment_reminders((select due_date + 3 from _inv));
select public.process_payment_reminders((select due_date + 4 from _inv));
select tests.eq((select payment_hold_at is not null from public.customers where id = (select v from tests.ctx where k = 'c')), true, 'on hold from day 13');
select tests.eq((select count(*)::int from public.notifications where title like '%blocked: bill unpaid'), 1, 'supplier told about the block once');
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select tests.throws(format('select public.place_order(%L, 2)', (select v from tests.ctx where k = 'c')), 'unpaid', 'customer on hold cannot order');
select tests.eq((public.get_customer_summary((select v from tests.ctx where k = 'c')) ->> 'customer_id')::uuid, (select v from tests.ctx where k = 'c'), 'customer on hold can still open the app and bills');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((select payment_hold from public.list_supplier_customers()), true, 'supplier list shows the hold');
-- Partial payment keeps the hold; full payment releases it
select public.record_payment((select v from tests.ctx where k = 'c'), 100, 'cash');
reset role;
select tests.eq((select payment_hold_at is not null from public.customers where id = (select v from tests.ctx where k = 'c')), true, 'part payment: still on hold');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.record_payment((select v from tests.ctx where k = 'c'), 100, 'cash');
reset role;
select tests.eq((select payment_hold_at is null from public.customers where id = (select v from tests.ctx where k = 'c')), true, 'paid in full: ordering open again');
select tests.eq((select count(*)::int from public.notifications where title = 'Thank you! You can order again'), 1, 'customer told they can order');
select public.process_payment_reminders((select due_date + 5 from _inv));
select tests.eq((select payment_hold_at is null from public.customers where id = (select v from tests.ctx where k = 'c')), true, 'paid bill never blocks again');

-- Pay later: supplier opens ordering again; the amount goes into next month's bill
insert into tests.ctx values ('cust2', tests.create_user('c2@bc.in', 'customer', 'Ravi'));
select tests.login((select v from tests.ctx where k = 'cust2')); set role authenticated;
insert into tests.ctx select 'c2', (public.connect_to_supplier('Ravi', '9000000013', '8 Main Rd', null, tests.supplier_code(), null, 5, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'd2', (public.record_delivery((select v from tests.ctx where k = 'c2'), 3, 3, (date_trunc('month', current_date) - interval '4 days')::date)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'cust2')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd2'), 3);
reset role;
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'c2'),
  (date_trunc('month', current_date) - interval '1 month')::date, (date_trunc('month', current_date) - interval '1 day')::date, current_date);
create temp table _inv2 as select id, due_date from public.invoices where customer_id = (select v from tests.ctx where k = 'c2');
select public.process_payment_reminders((select due_date + 3 from _inv2));
select tests.eq((select payment_hold_at is not null from public.customers where id = (select v from tests.ctx where k = 'c2')), true, 'second customer on hold');
select tests.login((select v from tests.ctx where k = 'cust2')); set role authenticated;
select tests.throws(format('select public.grant_pay_later(%L)', (select v from tests.ctx where k = 'c2')), 'owner or a manager', 'customer cannot give themselves pay later');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.grant_pay_later((select v from tests.ctx where k = 'c2'));
reset role;
select tests.eq((select payment_hold_at is null from public.customers where id = (select v from tests.ctx where k = 'c2')), true, 'pay later: ordering open again');
select public.process_payment_reminders((select due_date + 6 from _inv2));
select tests.eq((select payment_hold_at is null from public.customers where id = (select v from tests.ctx where k = 'c2')), true, 'pay later: not blocked again for this bill');
select tests.login((select v from tests.ctx where k = 'cust2')); set role authenticated;
select tests.eq((public.place_order((select v from tests.ctx where k = 'c2'), 2)).quantity, 2, 'customer can order after pay later');
reset role;
-- Next month's bill carries the unpaid ₹120
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'c2'),
  date_trunc('month', current_date)::date, date_trunc('month', current_date)::date, current_date + 1);
select tests.eq((select previous_balance from public.invoices where customer_id = (select v from tests.ctx where k = 'c2') and superseded_by is null), 120.00::numeric, 'next bill includes last month''s ₹120');
