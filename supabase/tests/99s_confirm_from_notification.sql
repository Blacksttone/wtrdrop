-- Confirm a delivery from the phone notification (one-time token)
insert into tests.ctx values
  ('sup_user', tests.create_user('sup@tok.in', 'supplier', 'Ravi')),
  ('cust_user', tests.create_user('cust@tok.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup_user')); set role authenticated;
select public.register_supplier('Blue Spring Waters', 'Ravi', '9876543210', 'sup@tok.in', '12 Anna Salai, Chennai', 'T Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust_user')); set role authenticated;
insert into tests.ctx select 'customer', (public.connect_to_supplier('Meena', '9876500000', '4 Lake View Rd', null, tests.supplier_code(), null, 5, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup_user')); set role authenticated;
insert into tests.ctx select 'd1', (public.record_delivery((select v from tests.ctx where k = 'customer'), 3, 3)).id;
reset role;
select tests.logout();

-- The notification sender mints a token; customers and strangers cannot
create temp table tok as select public.mint_delivery_confirm_token((select v from tests.ctx where k = 'd1')) as t;
grant select on tok to anon, authenticated;
select tests.eq((select t ~ '^[0-9a-f]{64}$' from tok), true, 'token minted');
select tests.eq((select count(*)::int from public.delivery_confirm_tokens where token_hash = (select t from tok)), 0, 'only the hash is stored');
set role anon;
select tests.throws($q$select public.mint_delivery_confirm_token(gen_random_uuid())$q$, 'permission denied', 'anon cannot mint tokens');
select tests.throws($q$select * from public.delivery_confirm_tokens$q$, 'permission denied', 'anon cannot read tokens');
select tests.eq(public.confirm_delivery_by_token('nope') ->> 'reason', 'invalid', 'bad token rejected');
select tests.eq(public.confirm_delivery_by_token(repeat('a', 64)) ->> 'reason', 'expired', 'unknown token rejected');
select tests.eq((public.delivery_token_waiting((select t from tok)) ->> 'waiting')::boolean, true, 'reminder check: still waiting');
select tests.eq((public.delivery_token_waiting('nope') ->> 'waiting')::boolean, false, 'reminder check: bad token');
-- Confirm button: no login needed
select tests.eq((public.confirm_delivery_by_token((select t from tok)) ->> 'quantity')::int, 3, 'confirmed 3 cans from the notification');
select tests.eq(public.confirm_delivery_by_token((select t from tok)) ->> 'reason', 'expired', 'token works only once');
select tests.eq((public.delivery_token_waiting((select t from tok)) ->> 'waiting')::boolean, false, 'no reminder after confirming');
reset role;
select tests.eq((select status from public.deliveries where id = (select v from tests.ctx where k = 'd1')), 'confirmed', 'delivery confirmed');
select tests.eq((select confirmed_by from public.deliveries where id = (select v from tests.ctx where k = 'd1')), (select v from tests.ctx where k = 'cust_user'), 'recorded as the customer');
select tests.eq((select current_stock from public.customer_stock where customer_id = (select v from tests.ctx where k = 'customer')), 8, 'stock went up 5 + 3');
select tests.eq(public.mint_delivery_confirm_token((select v from tests.ctx where k = 'd1')), null, 'no token for a confirmed delivery');
