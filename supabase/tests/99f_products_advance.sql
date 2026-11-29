-- Bottle cases, join advance, insights
insert into tests.ctx values
  ('sup', tests.create_user('s@pa.in', 'supplier', 'Ravi')),
  ('old', tests.create_user('old@pa.in', 'customer', 'Old Customer')),
  ('new', tests.create_user('new@pa.in', 'customer', 'New Customer'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
-- Existing customer joins before the advance is switched on
select tests.login((select v from tests.ctx where k = 'old')); set role authenticated;
insert into tests.ctx select 'c_old', (public.connect_to_supplier('Old', '9400000010', '4 Lake View, T Nagar', null, tests.supplier_code(1), null, 10, 2)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.set_join_advance(500);
insert into tests.ctx select 'p1l', (public.upsert_product('case_1l', 12, 180)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'new')); set role authenticated;
insert into tests.ctx select 'c_new', (public.connect_to_supplier('New', '9400000011', '9 Hill Rd, Adyar', null, tests.supplier_code(1), null, 10, 2)).id;
select tests.throws(format('select public.place_order(%L, 2)', (select v from tests.ctx where k = 'c_new')), 'joining advance', 'new customer must pay the advance first');
reset role;
select tests.eq((select advance_due from public.customers where id = (select v from tests.ctx where k = 'c_old')), null::numeric, 'old customers owe no advance');
select tests.login((select v from tests.ctx where k = 'old')); set role authenticated;
insert into tests.ctx select 'o_old', (public.place_order((select v from tests.ctx where k = 'c_old'), 2)).id;
-- Customer asks for 3 bottle cases with the order
select tests.eq(public.set_order_items((select v from tests.ctx where k = 'o_old'), jsonb_build_array(jsonb_build_object('product_id', (select v from tests.ctx where k = 'p1l'), 'quantity', 3))), 1, 'bottle cases added to the order');
select tests.eq((select unit_price from public.order_items), 180.00::numeric, 'case price from the product');
reset role;
select tests.login((select v from tests.ctx where k = 'new')); set role authenticated;
select tests.throws(format('select public.settle_join_advance(%L)', (select v from tests.ctx where k = 'c_new')), 'owner or a manager', 'customer cannot mark their own advance');
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.settle_join_advance((select v from tests.ctx where k = 'c_new'));
select tests.throws(format('select public.settle_join_advance(%L)', (select v from tests.ctx where k = 'c_new')), 'No advance', 'only once');
-- Deliver: 2 cans last month + 3 bottle cases
insert into tests.ctx select 'd', (public.record_delivery((select v from tests.ctx where k = 'c_old'), 2, 2, (date_trunc('month', current_date) - interval '3 days')::date)).id;
select public.record_product_sale((select v from tests.ctx where k = 'c_old'), (select v from tests.ctx where k = 'p1l'), 3,
  (select v from tests.ctx where k = 'o_old'), (date_trunc('month', current_date) - interval '3 days')::date);
reset role;
select tests.login((select v from tests.ctx where k = 'new')); set role authenticated;
select tests.eq((public.place_order((select v from tests.ctx where k = 'c_new'), 2)).quantity, 2, 'after the advance the new customer can order');
select tests.eq((select count(*)::int from public.product_sales), 0, 'customers see only their own bottle sales');
reset role;
select tests.login((select v from tests.ctx where k = 'old')); set role authenticated;
select public.confirm_delivery((select v from tests.ctx where k = 'd'), 2);
reset role;
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.run_my_billing();
reset role;
select tests.eq((select subtotal from public.invoices where customer_id = (select v from tests.ctx where k = 'c_old')), 620.00::numeric, 'bill = 2 cans × 40 + 3 cases × 180');
select tests.eq((select total_quantity from public.invoices where customer_id = (select v from tests.ctx where k = 'c_old')), 2, 'can count excludes bottle cases');
select tests.eq((select count(*)::int from public.invoice_items where product_sale_id is not null), 1, 'bottle line on the bill');
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.run_my_billing();
select tests.eq((select (public.supplier_insights() -> 'advances' ->> 'received')::numeric), 500.00::numeric, 'insights: advance received');
select tests.eq((select public.supplier_insights() -> 'areas') @> '[{"area": "T Nagar"}]'::jsonb, true, 'insights: area from the address');
reset role;
select tests.eq((select count(*)::int from public.invoice_items where product_sale_id is not null), 1, 'bottle cases billed only once');
select tests.eq(public.address_area('12, 2nd St, Anna Nagar - 600040'), 'Anna Nagar', 'area ignores the PIN code');
-- WhatsApp: important updates only, for people with a phone number
select tests.eq((select count(*)::int from public.notifications where notification_type = 'bill_generated' and whatsapp_status = 'pending'), 1, 'bill goes to WhatsApp');
select tests.eq((select count(*)::int from public.notifications where notification_type = 'feedback' and whatsapp_status = 'pending'), 0, 'minor updates do not');
