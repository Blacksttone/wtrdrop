-- Plans v3: supplier plan by customers, customer app fee by cans (slabs) on the water bill, admin controls
update public.platform_pricing set trial_days = 0;  -- these tests check billing after the free trial
insert into tests.ctx values
  ('sup', tests.create_user('s@fee.in', 'supplier', 'Ravi')),
  ('drv', tests.create_user('d@fee.in', 'supplier', 'Dinesh')),
  ('home', tests.create_user('h@fee.in', 'customer', 'Meena')),
  ('home2', tests.create_user('h2@fee.in', 'customer', 'Kumar')),
  ('store', tests.create_user('st@fee.in', 'customer', 'Raja Stores')),
  ('co1', tests.create_user('c1@fee.in', 'customer', 'Small Co')),
  ('co', tests.create_user('c@fee.in', 'customer', 'Big Co')),
  ('newbie', tests.create_user('n@fee.in', 'customer', 'New Home')),
  ('admin', tests.create_user('a@fee.in', 'customer', 'Owner'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'admin');

select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40)).id;
create temp table _inv as select (public.create_staff_invite('delivery', 'Dinesh')).code;
reset role;
grant select on _inv to authenticated;
select tests.login((select v from tests.ctx where k = 'drv')); set role authenticated;
select public.join_supplier_as_staff((select code from _inv));
reset role;

select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
insert into tests.ctx select 'h', (public.connect_to_supplier('Meena', '9400000010', '1 Lake View', null, tests.supplier_code(1), null, 5, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'home2')); set role authenticated;
insert into tests.ctx select 'h2', (public.connect_to_supplier('Kumar', '9400000017', '8 Lake View', null, tests.supplier_code(1), null, 5, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'store')); set role authenticated;
insert into tests.ctx select 'sacc', (public.create_customer_account('Raja Stores', 'store')).id;
insert into tests.ctx select 's1', (public.connect_to_supplier('Raja', '9400000011', '2 Market Rd', null, tests.supplier_code(1), null, 5, 2,
  'shop', 3, (select v from tests.ctx where k = 'sacc'), 'Main')).id;
reset role;
select tests.login((select v from tests.ctx where k = 'co1')); set role authenticated;
insert into tests.ctx select 'c1acc', (public.create_customer_account('Small Co', 'company')).id;
insert into tests.ctx select 'c1', (public.connect_to_supplier('Small', '9400000012', '3 IT Park', null, tests.supplier_code(1), null, 5, 2,
  'office', 10, (select v from tests.ctx where k = 'c1acc'), 'Office')).id;
reset role;
select tests.login((select v from tests.ctx where k = 'co')); set role authenticated;
insert into tests.ctx select 'cacc', (public.create_customer_account('Big Co', 'company')).id;
insert into tests.ctx select 'b1', (public.connect_to_supplier('Big', '9400000013', '4 Head Office', null, tests.supplier_code(1), null, 5, 2,
  'office', 50, (select v from tests.ctx where k = 'cacc'), 'Head office')).id;
reset role;
select tests.login((select v from tests.ctx where k = 'newbie')); set role authenticated;
insert into tests.ctx select 'n', (public.connect_to_supplier('New', '9400000016', '7 New St', null, tests.supplier_code(1), null, 5, 2)).id;
reset role;

-- Everyone except "newbie" joined two months ago (so last month is billable).
update public.customer_accounts set created_at = now() - interval '95 days'
  where owner_id <> (select v from tests.ctx where k = 'newbie');
update public.customers set created_at = created_at - interval '95 days'
  where id <> (select v from tests.ctx where k = 'n');
update public.suppliers set created_at = now() - interval '95 days';
create temp table _m as select (date_trunc('month', current_date) - interval '1 month')::date as lm, date_trunc('month', current_date)::date as tm;
grant select on _m to authenticated;

update public.customers set household_type = 'single' where id = (select v from tests.ctx where k = 'h');  -- single plan
-- Last month's deliveries: home 12 cans, home2 6 cans, store 60 cans, small company 7 cans.
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'dh', (public.record_delivery((select v from tests.ctx where k = 'h'), 12, 12, (select lm from _m) + 5)).id;
insert into tests.ctx select 'dh2', (public.record_delivery((select v from tests.ctx where k = 'h2'), 6, 6, (select lm from _m) + 5)).id;
insert into tests.ctx select 'ds', (public.record_delivery((select v from tests.ctx where k = 's1'), 60, 60, (select lm from _m) + 6)).id;
insert into tests.ctx select 'dc', (public.record_delivery((select v from tests.ctx where k = 'c1'), 7, 7, (select lm from _m) + 7)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'dh'), 12);
reset role;
select tests.login((select v from tests.ctx where k = 'home2')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'dh2'), 6);
reset role;
select tests.login((select v from tests.ctx where k = 'store')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'ds'), 60);
reset role;
select tests.login((select v from tests.ctx where k = 'co1')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'dc'), 7);
reset role;

-- Supplier plan: 2 home customers last month -> plan 1 ₹29, + 1 store ₹10 + 2 companies ₹29 each
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select lm from _m)) ->> 'customers')::int, 5, 'all kinds of customers count');
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select lm from _m)) ->> 'plan')::int, 1, '1–10 customers: plan 1');
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select lm from _m)) ->> 'total')::numeric, 0::numeric, 'plan 1 is free');

-- Customer fees for last month
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'h'), (select lm from _m)) ->> 'amount')::numeric, 10::numeric, 'single home 12 cans: 11–19 step ₹10');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'h2'), (select lm from _m)) ->> 'amount')::numeric, 0::numeric, 'family home 6 cans: free');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 's1'), (select lm from _m)) ->> 'amount')::numeric, 80::numeric, 'store 60 cans: 30×1.5 + 20×1.25 + 10×1 = ₹80');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'c1'), (select lm from _m)) ->> 'amount')::numeric, 14::numeric, 'company 7 cans × ₹2');
select tests.eq(public.slab_fee(20, (select company_slabs from public.platform_pricing)), 40::numeric, 'company 20 cans ₹40');
select tests.eq(public.slab_fee(21, (select company_slabs from public.platform_pricing)), 41.5::numeric, 'company 21 cans ₹41.50 (never cheaper)');
select tests.eq(public.slab_fee(60, (select company_slabs from public.platform_pricing)), 90::numeric, 'company 60 cans ₹90');
select tests.eq(public.slab_fee(49, (select store_slabs from public.platform_pricing)) < public.slab_fee(51, (select store_slabs from public.platform_pricing)), true, 'store: more cans never costs less');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'b1'), (select lm from _m)) ->> 'amount')::numeric, 0::numeric, 'company with no cans: nothing');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'n'), (select tm from _m)) ->> 'free_month')::boolean, true, 'month of joining is free');

-- The water bill carries the app fee (one bill, one payment)
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'h'), (select lm from _m), ((select tm from _m) - 1), current_date);
select tests.eq((select platform_fee from public.invoices where customer_id = (select v from tests.ctx where k = 'h')), 10::numeric, 'app fee ₹10 on the water bill');
select tests.eq((select count(*)::int from public.invoice_items ii join public.invoices i on i.id = ii.invoice_id
                  where i.customer_id = (select v from tests.ctx where k = 'h') and ii.fee_month is not null), 1, 'one fee line');

-- Monthly job: supplier bill only; no separate customer fee bills
select public.run_platform_billing(current_date);
select tests.eq((select count(*)::int from public.customer_fee_bills), 0, 'no separate customer fee bills');
select tests.eq((select total from public.platform_invoices where supplier_id = (select v from tests.ctx where k = 'sid') and month = (select lm from _m)), 0::numeric, 'supplier on the free plan');
select tests.eq((select plan from public.platform_invoices where supplier_id = (select v from tests.ctx where k = 'sid') and month = (select lm from _m)), 1::smallint, 'bill shows the plan');
select tests.eq((select customer_fees from public.generate_platform_invoice((select v from tests.ctx where k = 'sid'), (select tm from _m))), 0::numeric,
                'app fee not charged to the supplier until the customer pays');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.record_payment((select v from tests.ctx where k = 'h'), (select amount_due from public.invoices where customer_id = (select v from tests.ctx where k = 'h')), 'cash');
reset role;
select tests.eq((select customer_fees from public.generate_platform_invoice((select v from tests.ctx where k = 'sid'), ((select tm from _m) + interval '1 month')::date)), 10::numeric,
                'app fee is on the next supplier bill once the customer has paid');
select tests.eq((select customer_fees from public.generate_platform_invoice((select v from tests.ctx where k = 'sid'), ((select tm from _m) + interval '2 months')::date)), 0::numeric,
                'and only once');
-- Older fee bills (if any) can still be paid online
select public.generate_customer_fee_bill((select v from tests.ctx where k = 'h'), (select lm from _m));

-- Who sees what
select tests.login((select v from tests.ctx where k = 'home')); set role authenticated;
select tests.eq((select count(*)::int from public.customer_fee_bills), 1, 'customer sees only their own fee bill');
select tests.eq(jsonb_array_length(public.my_waterdrop_fee() -> 'places'), 1, 'customer sees their place this month');
select tests.eq((public.my_waterdrop_fee() ->> 'unpaid_total')::numeric, 10::numeric, 'unpaid fee total');
select tests.eq((select count(*)::int from public.platform_invoices), 0, 'customers cannot see supplier bills');
select tests.throws($q$select public.admin_update_pricing('{"home_free_cans": 1}')$q$, 'admin', 'customers cannot change prices');
insert into tests.ctx select 'fb', (public.start_customer_fee_payment((select id from public.customer_fee_bills)) ->> 'bill_id')::uuid;
select tests.throws('select public.finalize_platform_payment(''wdf_x123456'', 1)', 'permission denied', 'clients cannot mark payments paid');
reset role;
select tests.login((select v from tests.ctx where k = 'store')); set role authenticated;
select tests.throws(format('select public.start_customer_fee_payment(%L)', (select v from tests.ctx where k = 'fb')), 'not found', 'another customer cannot pay it');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((select count(*)::int from public.customer_fee_bills), 0, 'supplier does not see customer fee bills');
select tests.eq((public.my_platform_summary() ->> 'plan')::int, 1, 'supplier sees their plan');
reset role;
select tests.login((select v from tests.ctx where k = 'drv')); set role authenticated;
select tests.eq((select count(*)::int from public.platform_invoices), 0, 'delivery staff cannot see the Waterdrop bill');
reset role;

-- Customer pays online (Edge Function as service role)
set role service_role;
select public.record_customer_fee_order((select v from tests.ctx where k = 'fb'), 'wdf_test_0001', 10, (select v from tests.ctx where k = 'home'));
select tests.throws('select public.finalize_platform_payment(''wdf_test_0001'', 5)', 'less than the bill', 'short payment rejected');
select public.finalize_platform_payment('wdf_test_0001', 10, 'cf_1122');
select public.finalize_platform_payment('wdf_test_0001', 10, 'cf_1122');
reset role;
select tests.eq((select status from public.customer_fee_bills where id = (select v from tests.ctx where k = 'fb')), 'paid', 'fee bill paid by the gateway');
select tests.eq((select count(*)::int from public.notifications where title = 'Waterdrop fee paid'), 1, 'customer thanked once');
select tests.eq((select amount from public.generate_customer_fee_bill((select v from tests.ctx where k = 'h'), (select lm from _m))), 10::numeric, 'paid bill is not recalculated');

-- Admin: prices and plans
select tests.login((select v from tests.ctx where k = 'admin')); set role authenticated;
select tests.eq((public.admin_customer_fee_summary((select lm from _m)) ->> 'paid')::numeric, 10::numeric, 'admin sees fees collected');
select public.admin_update_pricing('{"sup_tiers": [{"max": 2, "fee": 99}, {"max": 4, "fee": 199}], "sup_top_fee": 300, "sup_extra_per_customer": 0, "owner_upi_id": "owner@okaxis"}');
select tests.throws($q$select public.admin_update_pricing('{"sup_tiers": [{"max": 5, "fee": 99}, {"max": 4, "fee": 199}]}')$q$, 'more customers', 'plans must go up');
select tests.throws($q$select public.admin_update_pricing('{"store_slabs": [{"upto": null, "rate": 1}, {"upto": 10, "rate": 2}]}')$q$, 'Slabs', 'open slab must be last');
select public.admin_update_pricing('{"store_slabs": [{"upto": 100, "rate": 0.5}, {"upto": null, "rate": 1}]}');
reset role;
-- This month 6 customers; last plan ends at 4 → top plan, flat ₹300
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select tm from _m)) ->> 'plan')::int, 3, 'above the last plan');
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select tm from _m)) ->> 'base_fee')::numeric, 300::numeric, 'top plan: flat fee');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 's1'), (select lm from _m)) ->> 'amount')::numeric, 30::numeric, 'store slabs editable: 60 × ₹0.5');
-- Kill switch
update public.platform_pricing set fees_enabled = false;
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'c1'), (select lm from _m)) ->> 'amount')::numeric, 0::numeric, 'fees can be switched off');
select tests.eq((public.supplier_plan_for((select v from tests.ctx where k = 'sid'), (select lm from _m)) ->> 'total')::numeric, 0::numeric, 'supplier fee off too');
