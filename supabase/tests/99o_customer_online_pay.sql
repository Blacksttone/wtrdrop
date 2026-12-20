-- Customer pays the water bill online (Cashfree split): supplier gets water money, Waterdrop keeps the app fee.
update public.platform_pricing set trial_days = 0;  -- these tests check billing after the free trial
insert into tests.ctx values
  ('sup', tests.create_user('s@cpay.in', 'supplier', 'Ravi')),
  ('home', tests.create_user('h@cpay.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40)).id;
select tests.throws($q$update public.suppliers set cashfree_vendor_id = 'HIJACK1' where owner_id = auth.uid()$q$, 'Not allowed', 'supplier cannot set the vendor id');
reset role;
select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
insert into tests.ctx select 'acc', (public.create_customer_account('Meena Home', 'home')).id;
insert into tests.ctx select 'h', (public.connect_to_supplier('Meena', '9400000010', '1 Lake View', null, tests.supplier_code(1), null, 5, 2,
  null, null, (select v from tests.ctx where k = 'acc'), null)).id;
reset role;
update public.customers set household_type = 'single' where id = (select v from tests.ctx where k = 'h');  -- single plan: 12 cans = ₹10
update public.customer_accounts set created_at = now() - interval '62 days';
update public.customers set created_at = created_at - interval '62 days';
update public.suppliers set created_at = now() - interval '62 days';
create temp table _m as select (date_trunc('month', current_date) - interval '1 month')::date as lm, date_trunc('month', current_date)::date as tm;
grant select on _m to authenticated;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'd', (public.record_delivery((select v from tests.ctx where k = 'h'), 12, 12, (select lm from _m) + 5)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd'), 12);
reset role;
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'h'), (select lm from _m), ((select tm from _m) - 1), current_date);
select tests.eq((select platform_fee from public.invoices where customer_id = (select v from tests.ctx where k = 'h')), 10::numeric, 'bill has ₹10 app fee');

-- No vendor yet: online pay is off.
select tests.logout();
select tests.throws(format($q$select public.start_customer_online_payment(%L, 490, 'wdc_t1', %L)$q$, (select v from tests.ctx where k = 'h'), (select v from tests.ctx where k = 'home')),
  'not set up online payments', 'needs the supplier set up for online payments');
update public.suppliers set cashfree_vendor_id = 'SUP7CUEK', cashfree_vendor_status = 'ACTIVE';

select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
select tests.eq((public.customer_online_pay_status((select v from tests.ctx where k = 'h')) ->> 'enabled')::boolean, true, 'customer sees online pay on');
reset role;
select tests.logout();
create temp table _p as select public.start_customer_online_payment((select v from tests.ctx where k = 'h'), 490, 'wdc_t2', (select v from tests.ctx where k = 'home')) as j;
select tests.eq(((select j from _p) ->> 'fee_share')::numeric, 10::numeric, 'Waterdrop keeps the ₹10 app fee');
select tests.eq(((select j from _p) ->> 'vendor_amount')::numeric, 480::numeric, 'supplier gets ₹480');
select tests.eq((select j ->> 'vendor_id' from _p), 'SUP7CUEK', 'split goes to the supplier vendor');
select public.confirm_gateway_payment('wdc_t2', 'cf_pay_1', 490);
select tests.eq((select status::text from public.payments where gateway_order_id = 'wdc_t2'), 'succeeded', 'payment recorded');
select tests.eq(public.unpaid_app_fees((select v from tests.ctx where k = 'h')), 0::numeric, 'no app fee left to collect');

-- Supplier's Waterdrop bill: the fee paid online is not charged again.
select tests.eq((select customer_fees_settled_online from public.generate_platform_invoice((select v from tests.ctx where k = 'sid'), (select tm from _m))), 10::numeric, 'app fee settled online');
select tests.eq((select total from public.platform_invoices where supplier_id = (select v from tests.ctx where k = 'sid') and month = (select tm from _m)), 0::numeric, 'nothing more to pass on');
