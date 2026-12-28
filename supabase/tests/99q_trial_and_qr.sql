-- First full month free and the QR-verified switch for deliveries.
insert into tests.ctx values
  ('sup', tests.create_user('s@trial.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@trial.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40)).id;
select tests.eq((public.my_trial_status() ->> 'active')::boolean, true, 'new supplier is on the free trial');
select tests.eq(extract(day from (public.my_trial_status() ->> 'ends_on')::date + 1)::int, 1, 'free until the end of a month');
select tests.eq((public.my_trial_status() ->> 'days_left')::int between 28 and 62, true, 'up to two months free');
reset role;
-- 11 customers, so a paid plan would apply.
insert into public.customers (supplier_id, customer_name, phone, address)
select (select v from tests.ctx where k = 'sid'), 'C' || g, '94000000' || lpad(g::text, 2, '0'), 'Street ' || g from generate_series(1, 11) g;
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), date_trunc('month', current_date)::date) ->> 'total')::numeric, 0::numeric, 'no fee during the trial');
update public.suppliers set created_at = now() - interval '120 days';
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), date_trunc('month', current_date)::date) ->> 'total')::numeric, 99::numeric, 'plan fee after the trial');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((public.my_trial_status() ->> 'active')::boolean, false, 'trial over');
-- QR: first scan switches the customer to scan deliveries.
select public.mark_customer_qr_verified((select id from public.customers where customer_name = 'C1'));
select tests.eq((select qr_verified_at is not null from public.customers where customer_name = 'C1'), true, 'QR marked as scanned');
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select tests.throws(format('select public.mark_customer_qr_verified(%L)', (select id from public.customers where customer_name = 'C2' limit 1)), 'Supplier account required', 'customers cannot mark it');
reset role;
-- Admin sets the trial length.
select tests.logout();
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'cu');
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.admin_set_trial_days(30);
reset role;
select tests.eq((select trial_days from public.platform_pricing), 30, 'trial length can be changed');
