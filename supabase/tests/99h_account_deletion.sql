-- Account deletion removes personal data; only the backend can run it; policy info is public
insert into tests.ctx values
  ('admin', tests.create_user('admin@ad.in', 'customer', 'Admin')),
  ('sup', tests.create_user('s@ad.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@ad.in', 'customer', 'Meena'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'admin');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 5, 2)).id;
select tests.throws(format('select public.anonymize_account(%L)', (select v from tests.ctx where k = 'cust')), 'permission denied', 'users cannot call it directly');
reset role;
select set_config('request.jwt.claims', '', false);
select public.anonymize_account((select v from tests.ctx where k = 'cust'));
select tests.eq((select full_name || coalesce(email, '') || coalesce(phone, '') from public.profiles where id = (select v from tests.ctx where k = 'cust')), 'Deleted user', 'name, email and phone removed');
select tests.eq((select is_disabled from public.profiles where id = (select v from tests.ctx where k = 'cust')), true, 'login disabled');
select tests.eq((select user_id from public.customers where id = (select v from tests.ctx where k = 'c')), null::uuid, 'supplier keeps the delivery record without the person');
select public.anonymize_account((select v from tests.ctx where k = 'sup'));
select tests.eq((select status::text || listed::text from public.suppliers), 'suspendedfalse', 'deleted owner: business hidden and paused');
select tests.login((select v from tests.ctx where k = 'admin')); set role authenticated;
select public.admin_update_business_info('{"legal_name": "Waterdrop Technologies", "email": "support@example.in", "x": "ignored"}'::jsonb);
reset role;
set role anon;
select tests.eq(public.public_business_info() -> 'business' ->> 'legal_name', 'Waterdrop Technologies', 'policy pages can read it without login');
select tests.eq((public.public_business_info() -> 'pricing' ->> 'home')::numeric, 59.00::numeric, 'pricing is public');
reset role;
