-- Customers are numbered 1, 2, 3 … per supplier; the number never changes
insert into tests.ctx values
  ('s1', tests.create_user('s1@no.in', 'supplier', 'One')),
  ('s2', tests.create_user('s2@no.in', 'supplier', 'Two')),
  ('a', tests.create_user('a@no.in', 'customer', 'Arun')),
  ('b', tests.create_user('b@no.in', 'customer', 'Bala')),
  ('c', tests.create_user('c@no.in', 'customer', 'Chitra'));
select tests.login((select v from tests.ctx where k = 's1')); set role authenticated;
select public.register_supplier('One Waters', 'One', '9400000501', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 's2')); set role authenticated;
select public.register_supplier('Two Waters', 'Two', '9400000502', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'a')); set role authenticated;
insert into tests.ctx select 'ca', (public.connect_to_supplier('Arun', '9400000510', '1 Main St', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'b')); set role authenticated;
insert into tests.ctx select 'cb', (public.connect_to_supplier('Bala', '9400000511', '2 Main St', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'c')); set role authenticated;
insert into tests.ctx select 'cc', (public.connect_to_supplier('Chitra', '9400000512', '3 Main St', null, tests.supplier_code(2), null, 0, 1)).id;
reset role;
select tests.eq((select customer_no from public.customers where id = (select v from tests.ctx where k = 'ca')), 1, 'first customer of supplier 1 is #1');
select tests.eq((select customer_no from public.customers where id = (select v from tests.ctx where k = 'cb')), 2, 'second customer of supplier 1 is #2');
select tests.eq((select customer_no from public.customers where id = (select v from tests.ctx where k = 'cc')), 1, 'numbers start at 1 for each supplier');
update public.customers set customer_no = 99 where id = (select v from tests.ctx where k = 'ca');
select tests.eq((select customer_no from public.customers where id = (select v from tests.ctx where k = 'ca')), 1, 'number cannot be changed');
select tests.login((select v from tests.ctx where k = 's1')); set role authenticated;
select tests.eq((select array_agg(customer_no order by customer_no) from public.list_supplier_customers()), array[1, 2], 'supplier list carries the numbers');
reset role;
