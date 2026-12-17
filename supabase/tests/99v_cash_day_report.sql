-- Cash at the door (delivery staff too) and each person's day report
insert into tests.ctx values
  ('own', tests.create_user('o@day.in', 'supplier', 'Ravi')),
  ('boy', tests.create_user('b@day.in', 'supplier', 'Dinesh')),
  ('cu', tests.create_user('c@day.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'own')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
insert into tests.ctx select 'inv', (public.create_staff_invite('delivery', 'Dinesh')).id;
reset role;
create temp table codes as select id, code from public.staff_invites;
grant select on codes to authenticated;
select tests.login((select v from tests.ctx where k = 'boy')); set role authenticated;
select public.join_supplier_as_staff((select code from codes where id = (select v from tests.ctx where k = 'inv')));
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
reset role;

-- Delivery boy: delivers 5, takes 4 empty back, collects ₹200 cash
select tests.login((select v from tests.ctx where k = 'boy')); set role authenticated;
select public.record_delivery((select v from tests.ctx where k = 'c'), 5, 5, null, null, null, 4);
select tests.throws(format('select public.record_payment(%L, 200, %L)', (select v from tests.ctx where k = 'c'), 'cash'), 'owner or a manager', 'delivery staff cannot use record_payment');
select public.collect_cash((select v from tests.ctx where k = 'c'), 200);
select tests.throws(format('select public.collect_cash(%L, 0)', (select v from tests.ctx where k = 'c')), 'between 1 and 100000', 'zero cash refused');
create temp table r as select public.my_day_report() as j;
select tests.eq((select (j ->> 'deliveries')::int from r), 1, 'one delivery today');
select tests.eq((select (j ->> 'full_cans')::int from r), 5, '5 full cans given');
select tests.eq((select (j ->> 'empty_cans')::int from r), 4, '4 empty cans taken back');
select tests.eq((select (j ->> 'cash')::numeric from r), 200::numeric, '₹200 cash taken');
select tests.throws(format('select public.my_day_report(null, %L)', (select v from tests.ctx where k = 'own')), 'only see your own', 'delivery staff cannot see the owner''s day');
reset role;
select tests.eq((select payment_method::text from public.payments where customer_id = (select v from tests.ctx where k = 'c')), 'cash', 'saved as cash');

-- Owner sees the boy's day; an outsider customer cannot call it
select tests.login((select v from tests.ctx where k = 'own')); set role authenticated;
select tests.eq(((public.my_day_report(null, (select v from tests.ctx where k = 'boy'))) ->> 'cash')::numeric, 200::numeric, 'owner sees the boy''s cash');
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select tests.throws(format('select public.collect_cash(%L, 50)', (select v from tests.ctx where k = 'c')), '', 'a customer cannot record cash');
reset role;
