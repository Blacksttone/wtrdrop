-- Public app config: anyone can read, only admins change it
insert into tests.ctx values
  ('adm', tests.create_user('a@cfg.in', 'customer', 'Admin')),
  ('cust', tests.create_user('c@cfg.in', 'customer', 'Meena'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'adm');
select tests.login((select v from tests.ctx where k = 'adm')); set role authenticated;
select public.admin_set_public_config('google_web_client_id', ' 123-abc.apps.googleusercontent.com ');
select tests.eq((select value from public.app_public_config where key = 'google_web_client_id'), '123-abc.apps.googleusercontent.com', 'admin sets it (trimmed)');
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select tests.eq((select count(*)::int from public.app_public_config), 1, 'customers can read it');
select tests.throws($q$select public.admin_set_public_config('google_web_client_id', 'x')$q$, 'Admin only', 'customers cannot change it');
select tests.throws($q$update public.app_public_config set value = 'x'$q$, 'permission denied', 'no direct writes');
reset role;
select tests.logout(); set role anon;
select tests.eq((select count(*)::int from public.app_public_config), 1, 'visible before login (needed on the sign-in screen)');
reset role;
