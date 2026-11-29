-- A refill is suggested only when 2 or fewer full cans are left
insert into tests.ctx values
  ('sup', tests.create_user('s@rf.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@rf.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
-- 5 cans, using 3 a day: runs out soon, but no refill yet
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 5, 3)).id;
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'order_now')::boolean, false, '5 cans: no refill request yet');
select public.customer_stock_check((select v from tests.ctx where k = 'c'), 3);
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'order_now')::boolean, false, '3 cans: still no refill');
select public.customer_stock_check((select v from tests.ctx where k = 'c'), 2);
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'order_now')::boolean, true, '2 cans: refill now');
select tests.eq(public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'level', 'low', '2 cans counts as low');
reset role;
select tests.eq((select low_stock_threshold from public.customers where id = (select v from tests.ctx where k = 'c')), 2, 'new customers: low from 2 cans');
