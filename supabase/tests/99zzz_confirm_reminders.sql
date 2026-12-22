-- Unconfirmed deliveries: reminders after 2 h, then every 4 h, daytime only, at most 6
insert into tests.ctx values
  ('sup', tests.create_user('s@rem.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@rem.in', 'customer', 'Vicky'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Rem Waters', 'Ravi', '9400000301', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Vicky', '9400000310', '4 Lake Rd', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
insert into tests.ctx select 'd', (public.record_delivery((select v from tests.ctx where k = 'c'), 2, 2, current_date)).id;
reset role;
-- 10:00 India time today
create temp table _t as select ((current_date + time '10:00') at time zone 'Asia/Kolkata') as t;
update public.deliveries set created_at = (select t from _t) - interval '1 hour' where id = (select v from tests.ctx where k = 'd');
create function pg_temp.rem_count() returns int language sql as $$
  select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'cu') and dedupe_key like 'confirm_remind:%' $$;

select tests.eq(public.remind_unconfirmed_deliveries((select t from _t)), 0, 'not before 2 hours');
update public.deliveries set created_at = (select t from _t) - interval '3 hours' where id = (select v from tests.ctx where k = 'd');
select tests.eq(public.remind_unconfirmed_deliveries((select t from _t)), 1, 'reminded after 2 hours');
select tests.eq(pg_temp.rem_count(), 1, 'customer got the reminder');
select tests.eq((select notification_type from public.notifications where dedupe_key like 'confirm_remind:%' limit 1), 'delivery_confirmation_required', 'same alert type → phone pop-up');
select tests.eq(public.remind_unconfirmed_deliveries((select t from _t) + interval '1 hour'), 0, 'not again within 4 hours');
select tests.eq(public.remind_unconfirmed_deliveries((select t from _t) + interval '5 hours'), 1, 'again after 4 hours');
select tests.eq(public.remind_unconfirmed_deliveries((select t from _t) + interval '14 hours'), 0, 'no reminders at night (midnight)');
-- confirmed → no more reminders
select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd'), 2);
reset role;
select tests.eq(public.remind_unconfirmed_deliveries((select t from _t) + interval '1 day'), 0, 'confirmed: no more reminders');
select tests.eq(pg_temp.rem_count(), 2, 'two reminders in all');
