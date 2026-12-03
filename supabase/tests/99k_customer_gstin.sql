-- Customer GSTIN is validated and frozen on the bill
insert into tests.ctx values
  ('sup', tests.create_user('s@gst.in', 'supplier', 'Ravi')),
  ('cust', tests.create_user('c@gst.in', 'customer', 'Meena'));
select tests.login((select v from tests.ctx where k = 'sup')); set role authenticated;
select public.register_supplier('Blue Waters', 'Ravi', '9400000001', null, 'Addr', null, 40);
reset role;
select tests.login((select v from tests.ctx where k = 'cust')); set role authenticated;
insert into tests.ctx select 'c', (public.connect_to_supplier('Meena Stores', '9400000010', '4 Lake View', null, tests.supplier_code(1), null, 4, 2)).id;
select tests.eq((public.set_customer_gstin((select v from tests.ctx where k = 'c'), ' 33abcde1234f1z5 ')).gstin, '33ABCDE1234F1Z5', 'GSTIN cleaned and saved');
select tests.throws(format('select public.set_customer_gstin(%L, %L)', (select v from tests.ctx where k = 'c'), '12345'), '15 characters', 'bad GSTIN refused');
reset role;
select tests.eq(position('''gstin'', c.gstin' in pg_get_functiondef('public.generate_invoice_for_customer(uuid, date, date, date)'::regprocedure)) > 0, true, 'bills freeze the customer GSTIN');
