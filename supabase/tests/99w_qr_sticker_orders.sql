-- QR sticker flow: auto order on join, admin updates status, the right people are told
insert into tests.ctx values
  ('adm', tests.create_user('a@qr.in', 'customer', 'Boss')),
  ('sup', tests.create_user('s@qr.in', 'supplier', 'Ravi')),
  ('cu', tests.create_user('c@qr.in', 'customer', 'Meena')),
  ('other', tests.create_user('o@qr.in', 'customer', 'Arun'));
update public.profiles set role = 'admin' where id = (select v from tests.ctx where k = 'adm');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Anna Nagar', 'Anna Nagar', 40);
reset role;
insert into tests.ctx select 'sid', id from public.suppliers where business_name = 'Blue Waters';
select tests.eq((select count(*)::int from public.qr_sticker_orders where kind = 'supplier' and supplier_id = (select v from tests.ctx where k = 'sid')), 1, 'supplier joins: QR board ordered');
select tests.eq((select due_on from public.qr_sticker_orders where kind = 'supplier' and supplier_id = (select v from tests.ctx where k = 'sid')),
  public.trial_end_date((select created_at from public.suppliers where id = (select v from tests.ctx where k = 'sid'))), 'due by the end of the free trial');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'adm')), 1, 'admin told about the new supplier');

select tests.login((select v from tests.ctx where k = 'cu')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena', '9400000010', '12, Lake View Road', null, tests.supplier_code(1), null, 10, 3)).id;
select tests.eq((select count(*)::int from public.qr_sticker_orders), 1, 'customer joins: their sticker ordered (and they see only theirs)');
insert into tests.ctx select 'o1', id from public.qr_sticker_orders;
select tests.eq((public.request_qr_sticker((select v from tests.ctx where k = 'c'))).id, (select v from tests.ctx where k = 'o1'), 'tapping order again returns the open one');
reset role;
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'sup')), 1, 'supplier told about the new customer''s sticker');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'adm')), 2, 'admin told about the customer''s sticker');

-- Only Waterdrop moves the status; supplier can only mark "pasted"
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select tests.throws(format('select public.set_qr_sticker_status(%L, %L)', (select v from tests.ctx where k = 'o1'), 'printing'), 'Waterdrop updates', 'supplier cannot set printing');
select tests.throws(format('select public.admin_set_qr_status(array[%L]::uuid[], %L)', (select v from tests.ctx where k = 'o1'), 'shipped'), 'Admins only', 'supplier cannot use the admin update');
reset role;
select tests.login((select v from tests.ctx where k = 'adm')); set role authenticated;
select tests.eq(public.admin_set_qr_status(array[(select v from tests.ctx where k = 'o1')]::uuid[], 'accepted'), 1, 'admin accepts from the waiting list');
select tests.eq(public.admin_set_qr_status(array[(select v from tests.ctx where k = 'o1')]::uuid[], 'preparing'), 1, 'admin: preparing');
select tests.eq((select status from public.qr_sticker_orders where id = (select v from tests.ctx where k = 'o1')), 'preparing', 'order is preparing');
select tests.eq(public.admin_set_qr_status(array[(select v from tests.ctx where k = 'o1'), (select id from public.qr_sticker_orders where kind = 'supplier')]::uuid[], 'shipped'), 2, 'admin ships both');
select tests.eq((select jsonb_array_length(public.admin_qr_orders())), 2, 'admin sees both open orders');
reset role;
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'cu')), 3, 'customer told only about their sticker (accepted, preparing, sent)');
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'cu') and message = 'Waterdrop accepted your QR sticker order.'), 1, 'customer told it was accepted');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and user_id = (select v from tests.ctx where k = 'sup')), 2, 'supplier told only about their own board (not the customer''s)');

-- First scan: the supplier is asked once; "Not now" keeps it to paste and does not ask again
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.mark_customer_qr_verified((select v from tests.ctx where k = 'c'));
select tests.eq((select status from public.qr_sticker_orders where id = (select v from tests.ctx where k = 'o1')), 'shipped', 'scan alone does not mark it pasted');
select tests.eq((public.qr_paste_question((select v from tests.ctx where k = 'c'))).id, (select v from tests.ctx where k = 'o1'), 'first scan asks "QR pasted?"');
select public.answer_qr_pasted((select v from tests.ctx where k = 'c'), false);
select tests.eq((public.qr_paste_question((select v from tests.ctx where k = 'c'))).id, null::uuid, 'after Not now: not asked again');
select tests.eq((select status from public.qr_sticker_orders where id = (select v from tests.ctx where k = 'o1')), 'shipped', 'after Not now: still to paste');
select public.answer_qr_pasted((select v from tests.ctx where k = 'c'), true);
reset role;
select tests.eq((select status from public.qr_sticker_orders where id = (select v from tests.ctx where k = 'o1')), 'delivered', 'confirmed: pasted');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'qr_sticker' and title = 'QR sticker pasted' and user_id = (select v from tests.ctx where k = 'cu')), 1, 'customer told it is pasted at home');

select tests.login((select v from tests.ctx where k = 'other')); set role authenticated;
select tests.throws(format('select public.request_qr_sticker(%L)', (select v from tests.ctx where k = 'c')), '', 'someone else cannot order for this customer');
select tests.eq((select count(*)::int from public.qr_sticker_orders), 0, 'others see nothing');
select tests.throws($q$select public.admin_qr_orders()$q$, 'Admins only', 'non-admin cannot list');
reset role;

select tests.login((select v from tests.ctx where k = 'adm')); set role authenticated;
create temp table ov as select public.admin_supplier_customers_qr((select v from tests.ctx where k = 'sid')) as j;
select tests.eq((select (j -> 0 ->> 'has_qr')::boolean from ov), true, 'overview: has QR');
reset role;
