-- Home plans: single steps, family 15 free then ₹29, bulk order +₹10
update public.platform_pricing set trial_days = 0, fees_enabled = true;
insert into tests.ctx values
  ('sup', tests.create_user('s@hp.in', 'supplier', 'Hosur Waters')),
  ('single', tests.create_user('one@hp.in', 'customer', 'Arun')),
  ('fam', tests.create_user('fam@hp.in', 'customer', 'Lakshmi'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Hosur Waters', 'Hosur', '9400000201', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'single')); set role authenticated;
insert into tests.ctx select 'cs', (public.connect_to_supplier('Arun', '9400000210', '1 Bagalur Rd', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'fam')); set role authenticated;
insert into tests.ctx select 'cf', (public.connect_to_supplier('Lakshmi', '9400000211', '2 Bagalur Rd', null, tests.supplier_code(1), null, 0, 2)).id;
reset role;
update public.customers set household_type = 'shared_room' where id = (select v from tests.ctx where k = 'cs');
update public.customers set household_type = 'couple' where id = (select v from tests.ctx where k = 'cf');
update public.customer_accounts set created_at = now() - interval '90 days';
update public.customers set created_at = now() - interval '90 days';
create temp table _hm as select date_trunc('month', (now() at time zone 'Asia/Kolkata')::date)::date as m;
grant select on _hm to authenticated;

-- deliveries this month (confirmed by the customer)
create or replace function pg_temp.give(p_key text, p_user text, p_qty int) returns void language plpgsql as $$
declare d uuid;
begin
  perform tests.login((select v from tests.ctx where k = 'sup')); set local role authenticated;
  d := (public.record_delivery((select v from tests.ctx where k = p_key), p_qty, p_qty, (select m from _hm))).id;
  reset role;
  perform tests.login((select v from tests.ctx where k = p_user)); set local role authenticated;
  perform public.confirm_delivery(d, p_qty);
  reset role;
end $$;

select tests.eq(public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'home_plan', 'single', 'bachelors are on the single plan');
select tests.eq(public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'home_plan', 'family', 'couple is on the family plan');
select pg_temp.give('cs', 'single', 10);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'amount')::numeric, 0::numeric, 'single 10 cans: free');
select pg_temp.give('cs', 'single', 10);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'amount')::numeric, 20::numeric, 'single exactly 20 cans: ₹20');
select pg_temp.give('cs', 'single', 21);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'amount')::numeric, 50::numeric, 'single 41 cans: ₹50');
select pg_temp.give('cf', 'fam', 15);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'amount')::numeric, 0::numeric, 'family 15 cans: free');
select pg_temp.give('cf', 'fam', 1);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'amount')::numeric, 29::numeric, 'family 16 cans: ₹29');
select pg_temp.give('cf', 'fam', 30);
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'amount')::numeric, 29::numeric, 'family 46 cans: still ₹29');

-- bulk order this month adds ₹10
select tests.login((select v from tests.ctx where k = 'fam')); set role authenticated;
select public.place_order((select v from tests.ctx where k = 'cf'), 25, null, null, true);
reset role;
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'bulk_fee')::numeric, 10::numeric, 'bulk order: ₹10');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cf'), (select m from _hm)) ->> 'amount')::numeric, 39::numeric, 'family ₹29 + bulk ₹10');
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'bulk_fee')::numeric, 0::numeric, 'no bulk order: no ₹10');
-- a cancelled bulk order does not count
select tests.login((select v from tests.ctx where k = 'single')); set role authenticated;
insert into tests.ctx select 'bo', (public.place_order((select v from tests.ctx where k = 'cs'), 25, null, null, true)).id;
select public.cancel_order((select v from tests.ctx where k = 'bo'));
reset role;
select tests.eq((public.customer_fee_for((select v from tests.ctx where k = 'cs'), (select m from _hm)) ->> 'bulk_fee')::numeric, 0::numeric, 'cancelled bulk order: no ₹10');

-- admin can change the plans
select tests.throws($q$select public.admin_update_pricing('{"home_single_tiers": [{"max": 20, "fee": 10}, {"max": 10, "fee": 20}]}')$q$, 'admin', 'only admin');
