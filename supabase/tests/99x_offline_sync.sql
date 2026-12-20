-- Offline deliveries: sent once, a second send is ignored, cash saved, pending order accepted
insert into tests.ctx values
  ('sup', tests.create_user('s@off.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@off.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
reset role;
update public.customers set auto_order_at = null;
insert into public.orders (supplier_id, customer_id, quantity, requested_delivery_date)
select supplier_id, id, 4, public.supplier_local_date() from public.customers where id = (select v from tests.ctx where k = 'c');

select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
create temp table r1 as select public.sync_offline_delivery('ref-abc-12345', (select v from tests.ctx where k = 'c'),
  (select id from public.orders limit 1), 4, 4, 3, public.supplier_local_date(), 120, null) as j;
create temp table r2 as select public.sync_offline_delivery('ref-abc-12345', (select v from tests.ctx where k = 'c'),
  (select id from public.orders limit 1), 4, 4, 3, public.supplier_local_date(), 120, null) as j;
select tests.eq((select (j ->> 'duplicate')::boolean from r1), false, 'first send saves');
select tests.eq((select (j ->> 'duplicate')::boolean from r2), true, 'second send is ignored');
select tests.eq((select count(*)::int from public.deliveries where client_ref = 'ref-abc-12345'), 1, 'one delivery only');
select tests.eq((select count(*)::int from public.payments where client_ref = 'ref-abc-12345' and amount = 120), 1, 'cash saved once');
select tests.eq((select status::text from public.orders limit 1) <> 'pending', true, 'pending order was accepted');
select tests.throws(format('select public.sync_offline_delivery(%L, %L, null, 2, 2, 0, %L)', 'ref-old-123456', (select v from tests.ctx where k = 'c'), public.supplier_local_date() - 9), '7 days', 'too old is refused');
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select tests.throws(format('select public.sync_offline_delivery(%L, %L, null, 2, 2, 0, %L)', 'ref-cust-12345', (select v from tests.ctx where k = 'c'), public.supplier_local_date()), '', 'customer cannot use it');
reset role;
