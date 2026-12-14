-- Automatic refill order when full cans drop to the customer's level (default 1).
insert into tests.ctx values
  ('sup', tests.create_user('s@auto.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@auto.in', 'customer', 'Meena')),
  ('cu2', tests.create_user('c2@auto.in', 'customer', 'Arun'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '1 Lake View', null, tests.supplier_code(1), null, 4, 1)).id;
select public.record_consumption((select v from tests.ctx where k = 'c'), 2);
reset role;
select tests.eq((select count(*)::int from public.orders), 0, '2 cans left: no order yet');

select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.record_consumption((select v from tests.ctx where k = 'c'), 1, tests.local_date((select v from tests.ctx where k = 'c')) - 1);
reset role;
select tests.eq((select current_stock from public.customer_stock where customer_id = (select v from tests.ctx where k = 'c')), 1, '1 can left');
select tests.eq((select count(*)::int from public.orders where customer_id = (select v from tests.ctx where k = 'c')), 1, 'order placed automatically at 1 can');
select tests.eq((select quantity from public.orders where customer_id = (select v from tests.ctx where k = 'c')), 7, 'no weekly cans set: daily use 1 × 7 = 7');
select tests.eq((select count(*)::int from public.notifications n join public.suppliers s on s.owner_id = n.user_id where n.title like 'Auto order%'), 1, 'supplier told');

-- Going lower does not order again while one is open.
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.record_consumption((select v from tests.ctx where k = 'c'), 1, tests.local_date((select v from tests.ctx where k = 'c')) - 2);
reset role;
select tests.eq((select count(*)::int from public.orders where customer_id = (select v from tests.ctx where k = 'c')), 1, 'no duplicate order');

-- Turned off: nothing happens.
select tests.login((select v from tests.ctx where k = 'cu2')); set role authenticated;
insert into tests.ctx select 'c2', (public.connect_to_supplier('Arun', '9400000011', '2 Lake View', null, tests.supplier_code(1), null, 3, 1)).id;
reset role;
update public.customers set weekly_required_cans = 7 where id = (select v from tests.ctx where k = 'c2');
select tests.login((select v from tests.ctx where k = 'cu2')); set role authenticated;
select public.set_auto_order_level((select v from tests.ctx where k = 'c2'), null);
select public.record_consumption((select v from tests.ctx where k = 'c2'), 3);
reset role;
select tests.eq((select count(*)::int from public.orders where customer_id = (select v from tests.ctx where k = 'c2')), 0, 'off: no automatic order');

-- Turning it on while already low orders right away; other people cannot change it.
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select tests.throws(format('select public.set_auto_order_level(%L, 1)', (select v from tests.ctx where k = 'c2')), 'Not allowed', 'cannot change another customer');
reset role;
select tests.login((select v from tests.ctx where k = 'cu2')); set role authenticated;
select public.set_auto_order_level((select v from tests.ctx where k = 'c2'), 1);
reset role;
select tests.eq((select count(*)::int from public.orders where customer_id = (select v from tests.ctx where k = 'c2')), 1, 'switching on while low orders now');
select tests.eq((select quantity from public.orders where customer_id = (select v from tests.ctx where k = 'c2')), 7, 'auto order = weekly required cans');
