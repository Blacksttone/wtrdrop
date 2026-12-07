-- Google sign-in: pick role + mobile once; cannot switch role after setting up; no other role changes.
insert into auth.users (email, raw_user_meta_data) values ('g@gmail.test', '{"full_name": "Gopi"}');
insert into tests.ctx select 'g', id from auth.users where email = 'g@gmail.test';
insert into tests.ctx values ('c', tests.create_user('c@setup.in', 'customer', 'Cust'));
select tests.eq((select role::text from public.profiles where id = (select v from tests.ctx where k = 'g')), 'customer', 'Google user starts as customer');
select tests.eq((select phone from public.profiles where id = (select v from tests.ctx where k = 'g')), null::text, 'no mobile yet');

select tests.login((select v from tests.ctx where k = 'g')); set role authenticated;
select tests.throws($q$select public.complete_first_time_setup('supplier', 'Gopi', '12')$q$, 'mobile', 'bad mobile rejected');
select tests.throws($q$select public.complete_first_time_setup('admin', 'Gopi', '9876543210')$q$, 'customer or supplier', 'cannot pick admin');
select public.complete_first_time_setup('supplier', 'Gopi K', '9876543210');
reset role;
select tests.eq((select role::text from public.profiles where id = (select v from tests.ctx where k = 'g')), 'supplier', 'became supplier');
select tests.eq((select phone from public.profiles where id = (select v from tests.ctx where k = 'g')), '9876543210', 'mobile saved');

-- After setting up a business the role is fixed.
select tests.login((select v from tests.ctx where k = 'g')); set role authenticated;
select public.register_supplier('Gopi Aqua', 'Gopi', '9876543210', null, 'Adyar', 'Adyar', 35);
select tests.throws($q$select public.complete_first_time_setup('customer', 'Gopi', '9876543210')$q$, 'already set up', 'cannot switch after setup');
select public.complete_first_time_setup('supplier', 'Gopi Kumar', '9876500000');
select tests.throws($q$update public.profiles set role = 'admin' where id = auth.uid()$q$, 'Not allowed', 'direct role change still blocked');
reset role;
select tests.eq((select full_name from public.profiles where id = (select v from tests.ctx where k = 'g')), 'Gopi Kumar', 'same role: details can be updated');
