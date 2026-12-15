-- Bulk orders for functions and events
insert into tests.ctx values
  ('sup', tests.create_user('s@bk.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@bk.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 4, 2)).id;
insert into tests.ctx select 'o', (public.place_bulk_order((select v from tests.ctx where k = 'c'), 60, tests.local_date((select v from tests.ctx where k = 'c')) + 5, 'Wedding', 'Sri Mahal, Anna Nagar', '9400000099', 'Before 7 am')).id;
select tests.eq((select is_bulk from public.orders where id = (select v from tests.ctx where k = 'o')), true, 'bulk order is marked bulk');
select tests.eq((select event_address from public.orders where id = (select v from tests.ctx where k = 'o')), 'Sri Mahal, Anna Nagar', 'event address kept');
select tests.eq((public.place_bulk_order((select v from tests.ctx where k = 'c'), 20, tests.local_date((select v from tests.ctx where k = 'c')), 'Party')).event_address, '4 Lake View', 'no address: home address used');
select tests.throws(format('select public.place_bulk_order(%L, 1, tests.local_date((select v from tests.ctx where k = ''c'')), %L)', (select v from tests.ctx where k = 'c'), 'Party'), 'between 2 and 1000', 'needs 2+ cans');
select tests.throws(format('select public.place_bulk_order(%L, 30, tests.local_date((select v from tests.ctx where k = ''c'')) - 1, %L)', (select v from tests.ctx where k = 'c'), 'Party'), 'next 90 days', 'no past date');
select tests.throws(format('select public.place_bulk_order(%L, 30, tests.local_date((select v from tests.ctx where k = ''c'')), %L)', (select v from tests.ctx where k = 'c'), ' '), 'what the water is for', 'event name needed');
reset role;
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'sup') and title like 'Bulk order: 60 cans for Wedding'), 1, 'supplier told about the bulk order');
