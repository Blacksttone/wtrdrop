-- Deliveries not confirmed in 3 days are confirmed automatically with the supplier's count
insert into tests.ctx values
  ('sup', tests.create_user('s@auto.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@auto.in', 'customer', 'Vicky'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Auto Waters', 'Ravi', '9400000401', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Vicky', '9400000410', '4 Lake Rd', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'old', (public.record_delivery((select v from tests.ctx where k = 'c'), 2, 2, current_date - 4)).id;
insert into tests.ctx select 'big', (public.record_delivery((select v from tests.ctx where k = 'c'), 1000, 1000, current_date - 4)).id;
insert into tests.ctx select 'new', (public.record_delivery((select v from tests.ctx where k = 'c'), 3, 3, current_date)).id;
reset role;
update public.deliveries set created_at = now() - interval '3 days 1 hour' where id = (select v from tests.ctx where k = 'old');
update public.deliveries set created_at = now() - interval '4 days' where id = (select v from tests.ctx where k = 'big');
update public.deliveries set created_at = now() - interval '2 days' where id = (select v from tests.ctx where k = 'new');

select tests.eq(public.auto_confirm_old_deliveries(), 1, 'only the delivery older than 3 days is auto-confirmed');
select tests.eq((select status::text from public.deliveries where id = (select v from tests.ctx where k = 'old')), 'confirmed', 'old delivery confirmed');
select tests.eq((select confirmed_quantity from public.deliveries where id = (select v from tests.ctx where k = 'old')), 2, 'with the supplier''s count');
select tests.eq((select auto_confirmed_at is not null from public.deliveries where id = (select v from tests.ctx where k = 'old')), true, 'marked as auto-confirmed');
select tests.eq((select status::text from public.deliveries where id = (select v from tests.ctx where k = 'new')), 'awaiting_confirmation', '2-day-old delivery still waits');
select tests.eq((select current_stock from public.customer_stock where customer_id = (select v from tests.ctx where k = 'c')), 2, 'stock moved by the auto-confirmed cans');
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'cu') and title = 'Delivery confirmed automatically'), 1, 'customer told');
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'sup') and title like 'Auto-confirmed:%'), 1, 'supplier told');
select tests.eq(public.auto_confirm_old_deliveries(), 0, 'running again changes nothing');
select tests.eq((select status::text from public.deliveries where id = (select v from tests.ctx where k = 'big')), 'awaiting_confirmation', '1000-can delivery is never auto-confirmed');
