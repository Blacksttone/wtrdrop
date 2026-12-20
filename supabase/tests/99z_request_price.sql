-- Accepting a join request sets the customer's price per can
insert into tests.ctx values
  ('sup', tests.create_user('s@price.in', 'supplier', 'Price Supplier')),
  ('cust', tests.create_user('c@price.in', 'customer', 'Price Customer')),
  ('cust2', tests.create_user('c2@price.in', 'customer', 'Default Customer'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'sid', (public.register_supplier('Price Waters', 'Price Supplier', '9400000101', null, 'Hosur', 'Hosur', 40)).id;
reset role;

select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'acc', (public.create_customer_account('Kumar Home', 'home')).id;
insert into tests.ctx select 'req', (public.request_supplier_connection((select v from tests.ctx where k = 'acc'), (select v from tests.ctx where k = 'sid'),
  'Kumar', '9400000110', '5 Temple St, Hosur')).id;
reset role;
select tests.login((select v from tests.ctx where k = 'cust2')); set role authenticated;
insert into tests.ctx select 'acc2', (public.create_customer_account('Ravi Home', 'home')).id;
insert into tests.ctx select 'req2', (public.request_supplier_connection((select v from tests.ctx where k = 'acc2'), (select v from tests.ctx where k = 'sid'),
  'Ravi', '9400000111', '9 Lake Rd, Hosur')).id;
reset role;

select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.throws(format('select public.decide_connection_request(%L, true, null, -5)', (select v from tests.ctx where k = 'req')), 'valid price', 'negative price refused');
select public.decide_connection_request((select v from tests.ctx where k = 'req'), true, null, 35);
select public.decide_connection_request((select v from tests.ctx where k = 'req2'), true);
reset role;
select tests.eq((select c.can_price from public.customers c join public.supplier_connection_requests r on r.customer_id = c.id
  where r.id = (select v from tests.ctx where k = 'req')), 35.00::numeric, 'approved customer gets the price set on accept');
select tests.eq((select public.effective_can_price(r.customer_id) from public.supplier_connection_requests r
  where r.id = (select v from tests.ctx where k = 'req2')), 40.00::numeric, 'no price on accept → supplier default');
select tests.eq((select count(*)::int from public.notifications n where n.user_id = (select v from tests.ctx where k = 'cust')
  and n.message like '%₹35.00 per can%'), 1, 'customer is told the price');
