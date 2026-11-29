-- Auto-assign to the nearest on-duty team member; owner fallback; reassignment; load sheet
insert into tests.ctx values
  ('owner', tests.create_user('o@da.in', 'supplier', 'Owner Ravi')),
  ('boyA', tests.create_user('a@da.in', 'supplier', 'Arun')),
  ('boyB', tests.create_user('b@da.in', 'supplier', 'Bala')),
  ('cust', tests.create_user('c@da.in', 'customer', 'Meena')),
  ('outsider', tests.create_user('x@da.in', 'supplier', 'Other'));
select tests.login((select v from tests.ctx where k = 'owner')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Blue Waters', 'Owner Ravi', '9400000001', null, 'Addr', null, 40)).id;
insert into tests.ctx select 'invA', (public.create_staff_invite('delivery', 'Arun')).id;
insert into tests.ctx select 'invB', (public.create_staff_invite('delivery', 'Bala')).id;
reset role;
create temp table codes as select id, code from public.staff_invites;
grant select on codes to authenticated;
select tests.login((select v from tests.ctx where k = 'boyA')); set role authenticated;
select public.join_supplier_as_staff((select code from codes where id = (select v from tests.ctx where k = 'invA')));
reset role;
select tests.login((select v from tests.ctx where k = 'boyB')); set role authenticated;
select public.join_supplier_as_staff((select code from codes where id = (select v from tests.ctx where k = 'invB')));
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 10, 2)).id;
select public.set_customer_location((select v from tests.ctx where k = 'c'), 13.0800, 80.2100, 10);
reset role;

-- Nobody on duty → owner
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'o1', (public.place_order((select v from tests.ctx where k = 'c'), 2)).id;
reset role;
select tests.eq((select assigned_to from public.orders where id = (select v from tests.ctx where k = 'o1')), (select v from tests.ctx where k = 'owner'), 'nobody on duty: owner gets it');

-- Arun is 1 km away, Bala 8 km away → Arun
select tests.login((select v from tests.ctx where k = 'boyA')); set role authenticated;
select public.update_my_location(13.0890, 80.2100, 15);
reset role;
select tests.login((select v from tests.ctx where k = 'boyB')); set role authenticated;
select public.update_my_location(13.1520, 80.2100, 15);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select public.cancel_order((select v from tests.ctx where k = 'o1'), 'test');
insert into tests.ctx select 'o2', (public.place_order((select v from tests.ctx where k = 'c'), 3)).id;
reset role;
select tests.eq((select assigned_to from public.orders where id = (select v from tests.ctx where k = 'o2')), (select v from tests.ctx where k = 'boyA'), 'nearest on-duty person gets it');
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'boyA') and title like 'New delivery%'), 1, 'Arun is told about it');

-- Arun goes off duty → Bala
select tests.login((select v from tests.ctx where k = 'boyA')); set role authenticated;
select public.set_my_duty(false);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select public.cancel_order((select v from tests.ctx where k = 'o2'), 'test');
insert into tests.ctx select 'o3', (public.place_order((select v from tests.ctx where k = 'c'), 4)).id;
reset role;
select tests.eq((select assigned_to from public.orders where id = (select v from tests.ctx where k = 'o3')), (select v from tests.ctx where k = 'boyB'), 'off-duty person skipped');
-- Stale location (> 30 min) is not used
update public.staff_locations set updated_at = now() - interval '2 hours' where user_id = (select v from tests.ctx where k = 'boyB');
select tests.eq(public.pick_delivery_person((select v from tests.ctx where k = 'sid'), (select v from tests.ctx where k = 'c')), (select v from tests.ctx where k = 'owner'), 'old location ignored → owner');

-- Reassign: owner yes, delivery boy no, outsider not allowed as assignee
select tests.login((select v from tests.ctx where k = 'boyB')); set role authenticated;
select tests.throws(format('select public.assign_order(%L, %L)', (select v from tests.ctx where k = 'o3'), (select v from tests.ctx where k = 'boyA')), 'owner or a manager', 'delivery staff cannot reassign');
select tests.eq((select count(*)::int from public.supplier_team()), 3, 'team list visible to delivery staff');
reset role;
select tests.login((select v from tests.ctx where k = 'owner')); set role authenticated;
select tests.throws(format('select public.assign_order(%L, %L)', (select v from tests.ctx where k = 'o3'), (select v from tests.ctx where k = 'outsider')), 'not in your team', 'cannot assign to an outsider');
select tests.eq((public.assign_order((select v from tests.ctx where k = 'o3'), (select v from tests.ctx where k = 'boyA'))).assigned_to, (select v from tests.ctx where k = 'boyA'), 'owner reassigns');
select tests.eq((select full_cans from public.supplier_load_sheet() where user_id = (select v from tests.ctx where k = 'boyA')), 4, 'load sheet: 4 cans for Arun');
reset role;
select tests.login((select v from tests.ctx where k = 'outsider')); set role authenticated;
select tests.throws('select public.update_my_location(13, 80)', 'Supplier account required', 'non-member cannot share location before registering');
select tests.eq((select count(*)::int from public.staff_locations), 0, 'outsider cannot see the team locations');
reset role;
