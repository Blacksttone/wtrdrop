-- Customers order a QR sticker; supplier + admin are notified; supplier moves it along; admin overview
insert into tests.ctx values
  ('sup', tests.create_user('s@qr.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@qr.in', 'customer', 'Meena')),
  ('other', tests.create_user('o@qr.in', 'customer', 'Arun')),
  ('adm', tests.create_user('a@qr.in', 'customer', 'Boss'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'adm');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
reset role;

select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'o1', (public.request_qr_sticker((select v from tests.ctx where k = 'c'), 'Near the gate')).id;
select tests.eq((public.request_qr_sticker((select v from tests.ctx where k = 'c'))).id, (select v from tests.ctx where k = 'o1'), 'second tap returns the same open order');
select tests.eq((select count(*)::int from public.qr_sticker_orders), 1, 'customer sees own order');
reset role;
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'sup')), 1, 'supplier notified once');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'adm')), 1, 'admin notified');

select tests.login((select v from tests.ctx where k = 'other')); set role authenticated;
select tests.throws(format('select public.request_qr_sticker(%L)', (select v from tests.ctx where k = 'c')), '', 'someone else cannot order for this customer');
select tests.eq((select count(*)::int from public.qr_sticker_orders), 0, 'others cannot see the order');
select tests.throws(format('select public.admin_supplier_customers_qr(%L)', (select id from public.suppliers limit 1)), 'Admins only', 'non-admin cannot see the overview');
reset role;

select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.set_qr_sticker_status((select v from tests.ctx where k = 'o1'), 'printing');
select public.set_qr_sticker_status((select v from tests.ctx where k = 'o1'), 'delivered');
select tests.throws(format('select public.set_qr_sticker_status(%L, %L)', (select v from tests.ctx where k = 'o1'), 'cancelled'), 'already closed', 'closed order cannot change');
reset role;
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'cu')), 2, 'customer told: printing + delivered');

select tests.login((select v from tests.ctx where k = 'adm')); set role authenticated;
create temp table ov as select public.admin_supplier_customers_qr((select id from public.suppliers where business_name = 'Blue Waters')) as j;
select tests.eq((select jsonb_array_length(j) from ov), 1, 'one customer listed');
select tests.eq((select (j -> 0 ->> 'has_qr')::boolean from ov), true, 'delivered sticker counts as having a QR');
select tests.eq((select j -> 0 ->> 'qr_order_status' from ov), 'delivered', 'latest order status shown');
reset role;
