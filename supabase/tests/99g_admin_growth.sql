-- Verified badge (admin only) and the growth dashboard
insert into tests.ctx values
  ('admin', tests.create_user('admin@ag.in', 'customer', 'Admin')),
  ('sup', tests.create_user('s@ag.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@ag.in', 'customer', 'Meena'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'admin');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40)).id;
update public.suppliers set listed = true where id = public.my_supplier_id();
select tests.throws(format('select public.admin_set_supplier_verified(%L, true)', (select v from tests.ctx where k = 'sid')), 'dmin', 'supplier cannot verify itself');
select tests.throws(format('insert into public.supplier_verification (supplier_id) values (%L)', (select v from tests.ctx where k = 'sid')), 'row-level security', 'no direct insert either');
select tests.throws('select public.admin_growth()', 'dmin', 'growth is admin only');
reset role;
select tests.login((select v from tests.ctx where k = 'admin')); set role authenticated;
select tests.eq(public.admin_set_supplier_verified((select v from tests.ctx where k = 'sid'), true, 'Called the owner'), true, 'admin verifies after a call');
select tests.eq((select verified_at is not null from public.admin_list_suppliers() where id = (select v from tests.ctx where k = 'sid')), true, 'admin list shows verified');
select tests.eq(jsonb_array_length(public.admin_growth() -> 'months'), 12, 'growth: 12 months');
select tests.eq((public.admin_growth() -> 'totals' ->> 'verified')::int, 1, 'growth: verified count');
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select tests.eq((select verified from public.search_suppliers('Blue')), true, 'customers see the badge in search');
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', 'Addr', null, tests.supplier_code(1), null, 5, 2)).id;
select tests.eq((public.my_supplier_quality((select v from tests.ctx where k = 'c')) ->> 'verified')::boolean, true, 'and in their app');
reset role;
select tests.eq((select count(*)::int from public.notifications where title like 'Your business is verified%'), 1, 'supplier told');
