-- Auto refill schedule, complaints & ratings, water quality
insert into tests.ctx values
  ('sup', tests.create_user('s@cf.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@cf.in', 'customer', 'Meena')),
  ('other', tests.create_user('o@cf.in', 'customer', 'Other'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
select tests.eq((public.set_water_quality('{"tds_ppm": "45", "tested_on": "2026-11-20", "bis_license": "CM/L-123", "report_url": "javascript:x"}'::jsonb) ->> 'tds_ppm')::int, 45, 'supplier saves water quality');
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 10, 2)).id;
select tests.eq(public.my_supplier_quality((select v from tests.ctx where k = 'c')) -> 'quality' ->> 'bis_license', 'CM/L-123', 'customer sees the BIS licence');
select tests.eq(public.my_supplier_quality((select v from tests.ctx where k = 'c')) -> 'quality' ->> 'report_url', null, 'unsafe report link dropped');

-- Refill: Monday + Thursday, 4 cans
select public.set_refill_schedule((select v from tests.ctx where k = 'c'), array[1,4]::smallint[], 4);
select tests.throws(format('select public.set_refill_schedule(%L, array[]::smallint[], 4)', (select v from tests.ctx where k = 'c')), 'at least one day', 'needs a day');
reset role;
-- 2026-11-30 is a Monday, 2026-12-01 a Tuesday. Only 1 can left (low-stock auto order off here).
update public.customers set auto_order_at = null where id = (select v from tests.ctx where k = 'c');
update public.customer_stock set has_opening_stock = true, current_stock = 1 where customer_id = (select v from tests.ctx where k = 'c');
select tests.eq(public.run_refill_schedules('2026-12-01'), 0, 'no order on Tuesday');
select tests.eq(public.run_refill_schedules('2026-11-30'), 1, 'order on Monday');
select tests.eq(public.run_refill_schedules('2026-11-30'), 0, 'only once a day');
select tests.eq((select quantity from public.orders where customer_id = (select v from tests.ctx where k = 'c')), 4, '4 cans ordered');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'auto_refill'), 1, 'customer told');
-- Open order still waiting → Thursday is skipped
select tests.eq(public.run_refill_schedules('2026-12-03'), 0, 'skipped while an order is still open');
-- Skip until a date
update public.orders set status = 'delivered' where customer_id = (select v from tests.ctx where k = 'c');
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select public.set_refill_schedule((select v from tests.ctx where k = 'c'), array[1,4]::smallint[], 4, true, '2026-12-10');
reset role;
select tests.eq(public.run_refill_schedules('2026-12-07'), 0, 'skip-until respected');
select tests.eq(public.run_refill_schedules('2026-12-10'), 1, 'runs again after the skip date');
-- Cans still left → no scheduled order; low → it orders
update public.orders set status = 'delivered' where customer_id = (select v from tests.ctx where k = 'c');
update public.customer_stock set has_opening_stock = true, current_stock = 5 where customer_id = (select v from tests.ctx where k = 'c');
select tests.eq(public.run_refill_schedules('2026-12-14'), 0, 'no scheduled order while 5 cans are left');
update public.customer_stock set current_stock = 1 where customer_id = (select v from tests.ctx where k = 'c');
select tests.eq(public.run_refill_schedules('2026-12-17'), 1, 'scheduled order when only 1 can is left');

-- Feedback
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'f1', (public.submit_feedback((select v from tests.ctx where k = 'c'), 'complaint', null, 'leak', 'One can was leaking')).id;
select tests.throws(format('select public.submit_feedback(%L, %L)', (select v from tests.ctx where k = 'c'), 'complaint'), 'feedback_shape_ck', 'complaint needs a category');
select public.submit_feedback((select v from tests.ctx where k = 'c'), 'rating', 5);
reset role;
select tests.eq((select count(*)::int from public.notifications where notification_type = 'feedback'), 1, 'supplier told about the complaint only');
select tests.login((select v from tests.ctx where k = 'other')); set role authenticated;
select tests.eq((select count(*)::int from public.customer_feedback), 0, 'others cannot read feedback');
select tests.throws(format('select public.reply_feedback(%L, %L)', (select v from tests.ctx where k = 'f1'), 'x'), 'Not allowed', 'others cannot reply');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((public.reply_feedback((select v from tests.ctx where k = 'f1'), 'Sorry, we will replace it today')).status, 'resolved', 'supplier replies and resolves');
select tests.eq((select average from public.supplier_rating((select id from public.suppliers limit 1))), 5.0::numeric, 'average rating');
reset role;
select tests.eq((select count(*)::int from public.notifications where title = 'Your supplier replied'), 1, 'customer told about the reply');
