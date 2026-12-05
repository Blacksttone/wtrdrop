-- Daily use comes from the last two months: the customer's log and the cans delivered
insert into tests.ctx values
  ('sup', tests.create_user('s@tm.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@tm.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 10, 1)).id;
select tests.eq(public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'basis', 'configured', 'no data yet: the set daily use');
reset role;

-- Supplier delivered 10 cans 40 days ago, 10 cans 20 days ago and 6 cans today (all confirmed):
-- 20 cans used in 40 days = 0.5 a day.
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'd1', (public.record_delivery((select v from tests.ctx where k = 'c'), 10, 10, tests.local_date((select v from tests.ctx where k = 'c')) - 40)).id;
insert into tests.ctx select 'd2', (public.record_delivery((select v from tests.ctx where k = 'c'), 10, 10, tests.local_date((select v from tests.ctx where k = 'c')) - 20)).id;
insert into tests.ctx select 'd3', (public.record_delivery((select v from tests.ctx where k = 'c'), 6, 6)).id;
-- An old delivery outside the two months is ignored.
insert into tests.ctx select 'd0', (public.record_delivery((select v from tests.ctx where k = 'c'), 50, 50, tests.local_date((select v from tests.ctx where k = 'c')) - 90)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd0'), 50);
select public.confirm_delivery((select v from tests.ctx where k = 'd1'), 10);
select public.confirm_delivery((select v from tests.ctx where k = 'd2'), 10);
select public.confirm_delivery((select v from tests.ctx where k = 'd3'), 6);
select tests.eq(public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'basis', 'deliveries', 'uses the cans delivered');
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'avg_daily_consumption')::numeric, 0.50, '20 cans over 40 days = 0.5 a day');
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'deliveries_used')::int, 3, 'only the last two months count');

-- The customer also logs 1.5 a day for 4 days, 30 days ago (older than the old 7-day window):
-- log says 1.5, deliveries say 0.5, so 1.0 a day.
select public.record_consumption((select v from tests.ctx where k = 'c'), 1, tests.local_date((select v from tests.ctx where k = 'c')) - d)
  from generate_series(0, 1) d;
select public.record_consumption((select v from tests.ctx where k = 'c'), 2, tests.local_date((select v from tests.ctx where k = 'c')) - d)
  from generate_series(2, 3) d;
select tests.eq(public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'basis', 'blend', 'log and deliveries together');
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'avg_daily_consumption')::numeric, 1.00, 'average of 1.5 and 0.5');
reset role;
