-- Expenses and profit
insert into tests.ctx values
  ('own', tests.create_user('o@exp.in', 'supplier', 'Ravi')),
  ('boy', tests.create_user('b@exp.in', 'supplier', 'Dinesh')),
  ('cu', tests.create_user('c@exp.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'own')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
insert into tests.ctx select 'inv', (public.create_staff_invite('delivery', 'Dinesh')).id;
reset role;
create temp table codes as select id, code from public.staff_invites; grant select on codes to authenticated;
select tests.login((select v from tests.ctx where k = 'boy')); set role authenticated;
select public.join_supplier_as_staff((select code from codes where id = (select v from tests.ctx where k = 'inv')));
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
reset role;

-- Delivery boy: fuel yes, salary no; sees only his own
select tests.login((select v from tests.ctx where k = 'boy')); set role authenticated;
select public.add_expense('fuel', 300, null, 'Diesel');
select tests.throws($q$select public.add_expense('salary', 9000)$q$, 'owner or a manager', 'staff cannot add salary');
select tests.throws($q$select public.supplier_profit()$q$, 'owner or a manager', 'staff cannot see profit');
reset role;
select tests.login((select v from tests.ctx where k = 'own')); set role authenticated;
select public.add_expense('salary', 1700);
select tests.throws($q$select public.add_expense('fuel', 10, public.supplier_local_date() + 2)$q$, 'future', 'no future dates');
select tests.eq((select count(*)::int from public.supplier_expenses), 2, 'owner sees all expenses');
-- 10 cans delivered at 40 = 400 income
select public.record_delivery((select v from tests.ctx where k = 'c'), 10, 10, null, null, null, 0);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.confirm_delivery((select id from public.deliveries limit 1), 10, null);
reset role;
select tests.login((select v from tests.ctx where k = 'own')); set role authenticated;
create temp table pr as select public.supplier_profit() as j;
select tests.eq((select (j ->> 'income')::numeric from pr), 400::numeric, 'income 10 × ₹40');
select tests.eq((select (j ->> 'expenses')::numeric from pr), 2000::numeric, 'expenses 300 + 1700');
select tests.eq((select (j ->> 'profit')::numeric from pr), -1600::numeric, 'profit = income − expenses');
select tests.eq((select (j ->> 'cost_per_can')::numeric from pr), 200::numeric, 'cost per can');
select tests.eq((select jsonb_array_length(j -> 'series') from pr), 6, 'six months of history');
reset role;
select tests.login((select v from tests.ctx where k = 'boy')); set role authenticated;
select tests.eq((select count(*)::int from public.supplier_expenses), 1, 'staff sees only own expense');
reset role;
