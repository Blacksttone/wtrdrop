-- Supplier "Today's water plan": needed / loaded / delivered / missing details
insert into tests.ctx values
  ('sup', tests.create_user('s@today.in', 'supplier', 'Ravi')),
  ('c1u', tests.create_user('c1@today.in', 'customer', 'Meena')),
  ('c2u', tests.create_user('c2@today.in', 'customer', 'Arun'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'c1u')); set role authenticated;
insert into tests.ctx select 'c1', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road, Anna Nagar', null, tests.supplier_code(1), null, 10, 5)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'c2u')); set role authenticated;
insert into tests.ctx select 'c2', (public.connect_to_supplier('Arun', null, 'Guindy', null, tests.supplier_code(1), null, 10, 5)).id;
reset role;
update public.profiles set phone = null where id = (select v from tests.ctx where k = 'c2u');
update public.customers set auto_order_at = null;
-- Two orders today: 6 + 4 cans
insert into public.orders (supplier_id, customer_id, quantity, requested_delivery_date)
select c.supplier_id, c.id, q, public.supplier_local_date() from public.customers c
 join (values ((select v from tests.ctx where k = 'c1'), 6), ((select v from tests.ctx where k = 'c2'), 4)) x(id, q) on x.id = c.id;

select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
create temp table t1 as select public.supplier_today() as j;
select tests.eq((select (j ->> 'cans_needed')::int from t1), 10, 'needs 10 cans today');
select tests.eq((select (j ->> 'load_more')::int from t1), 10, 'nothing loaded: load 10');
select tests.eq((select count(*)::int from t1, jsonb_array_elements(j -> 'issues') i where i ->> 'kind' = 'no_phone'), 1, 'missing phone flagged');
select tests.eq((select count(*)::int from t1, jsonb_array_elements(j -> 'issues') i where i ->> 'kind' = 'short_address'), 1, 'short address flagged');
select tests.eq((select count(*)::int from t1, jsonb_array_elements(j -> 'issues') i where i ->> 'kind' = 'no_location'), 2, 'missing map location flagged');
select tests.eq((select count(*)::int from t1, jsonb_array_elements(j -> 'issues') i where i ->> 'kind' = 'not_loaded'), 1, 'nothing loaded flagged');
-- Load 8, then 4 more (two trips)
select public.record_vehicle_load(8);
select public.record_vehicle_load(4);
select tests.throws($q$select public.record_vehicle_load(0)$q$, 'between 1 and 1000', 'needs a real number');
create temp table t2 as select public.supplier_today() as j;
select tests.eq((select (j ->> 'loaded')::int from t2), 12, 'loaded 12 in two trips');
select tests.eq((select (j ->> 'spare')::int from t2), 2, '2 spare cans on the vehicle');
select tests.eq((select (j -> 'people' -> 0 ->> 'trips')::int from t2), 2, 'two trips for the driver');
-- Deliver 6 to Meena
select public.update_order_status((select id from public.orders where customer_id = (select v from tests.ctx where k = 'c1')), 'accepted');
select public.record_delivery((select v from tests.ctx where k = 'c1'), 6, 6, null,
  (select id from public.orders where customer_id = (select v from tests.ctx where k = 'c1')));
create temp table t3 as select public.supplier_today() as j;
select tests.eq((select (j ->> 'delivered_cans')::int from t3), 6, 'delivered 6');
select tests.eq((select (j ->> 'on_vehicle')::int from t3), 6, '6 still on the vehicle');
select tests.eq((select (j ->> 'cans_needed')::int from t3), 4, '4 still to deliver');
select tests.eq((select (j ->> 'load_more')::int from t3), 0, 'enough on the vehicle');
reset role;
-- Customers cannot see or record loads
select tests.login((select v from tests.ctx where k = 'c1u')); set role authenticated;
select tests.throws($q$select public.supplier_today()$q$, 'Supplier account required', 'customers cannot see the plan');
select tests.throws($q$select public.record_vehicle_load(3)$q$, 'Supplier', 'customers cannot record loads');
select tests.eq((select count(*)::int from public.vehicle_loads), 0, 'customers cannot read loads');
reset role;
