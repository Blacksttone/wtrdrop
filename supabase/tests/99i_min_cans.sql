-- Minimum cans decides the refill; emails only for important things
insert into tests.ctx values
  ('sup', tests.create_user('s@mc.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@mc.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 4, 2)).id;
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'order_now')::boolean, false, '4 cans, minimum 2: no refill');
select public.set_minimum_cans((select v from tests.ctx where k = 'c'), 5);
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'order_now')::boolean, true, 'minimum 5: refill now');
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'minimum_cans')::int, 5, 'minimum shown');
select tests.throws(format('select public.set_minimum_cans(%L, 0)', (select v from tests.ctx where k = 'c')), 'between 1 and 100', 'at least 1');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((public.set_minimum_cans((select v from tests.ctx where k = 'c'), 3)).low_stock_threshold, 3, 'supplier can set it too');
reset role;
select tests.eq((select count(*)::int from public.notifications where email_status = 'pending' and notification_type not in ('bill_generated', 'payment_overdue', 'account')), 0, 'no email for minor updates');
