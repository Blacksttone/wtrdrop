-- Weekly required cans: set by customer or supplier, used for the prediction and the supplier total
insert into tests.ctx values
  ('sup', tests.create_user('s@wk.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@wk.in', 'customer', 'Meena')),
  ('other', tests.create_user('o@wk.in', 'customer', 'Other'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 10, 0)).id;
select tests.eq((public.set_weekly_required_cans((select v from tests.ctx where k = 'c'), 14)).weekly_required_cans, 14, 'customer sets 14 a week');
select tests.eq(public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'basis', 'weekly', 'prediction uses weekly cans');
select tests.eq((public.get_stock_prediction((select v from tests.ctx where k = 'c')) ->> 'avg_daily_consumption')::numeric, 2.00, '14 a week = 2 a day');
select tests.throws(format('select public.set_weekly_required_cans(%L, -3)', (select v from tests.ctx where k = 'c')), 'between 0 and 1000', 'negative rejected');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.eq((public.set_weekly_required_cans((select v from tests.ctx where k = 'c'), 21)).weekly_required_cans, 21, 'supplier can change it');
select tests.eq((select weekly_required_cans from public.list_supplier_customers() where id = (select v from tests.ctx where k = 'c')), 21, 'customer list shows it');
select tests.eq((public.get_supplier_dashboard() ->> 'weekly_required_total')::int, 21, 'dashboard weekly total');
reset role;
select tests.login((select v from tests.ctx where k = 'other')); set role authenticated;
select tests.throws(format('select public.set_weekly_required_cans(%L, 5)', (select v from tests.ctx where k = 'c')), 'Not allowed', 'outsider blocked');
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
select tests.eq((public.set_weekly_required_cans((select v from tests.ctx where k = 'c'), 0)).weekly_required_cans, null::int, '0 clears it');
reset role;
