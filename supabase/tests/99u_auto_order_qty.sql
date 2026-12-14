-- Auto order quantity: weekly cans, else daily use × 7, else last order, else 2
insert into tests.ctx values
  ('sup', tests.create_user('s@aq.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@aq.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
reset role;
update public.customers set weekly_required_cans = null, daily_consumption = 3 where id = (select v from tests.ctx where k = 'c');
select tests.eq(public.usual_refill_quantity((select v from tests.ctx where k = 'c')), 21, 'no weekly set: 3 a day × 7 = 21');
update public.customers set weekly_required_cans = 12 where id = (select v from tests.ctx where k = 'c');
select tests.eq(public.usual_refill_quantity((select v from tests.ctx where k = 'c')), 12, 'weekly cans used when set');
update public.customers set weekly_required_cans = null, daily_consumption = 0 where id = (select v from tests.ctx where k = 'c');
select tests.eq(public.usual_refill_quantity((select v from tests.ctx where k = 'c')), 2, 'nothing known: 2 cans');
-- Low stock: the automatic order uses the weekly cans
update public.customers set weekly_required_cans = 9, auto_order_at = 1 where id = (select v from tests.ctx where k = 'c');
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.customer_stock_check((select v from tests.ctx where k = 'c'), 1);
reset role;
select tests.eq((select quantity from public.orders where customer_id = (select v from tests.ctx where k = 'c')), 9, 'automatic order for the 9 weekly cans');
