-- Bill numbers: <short name>-001-26/27, starting again at 001 each financial year (April–March)
select tests.eq(public.fy_label('2026-04-01'), '26/27', '1 April starts a new financial year');
select tests.eq(public.fy_label('2027-03-31'), '26/27', '31 March is still the old year');
select tests.eq(public.bill_prefix_for('Tamil water'), 'TW', 'short name from the business name');
select tests.eq(public.format_bill_number('TW', 7, '26/27'), 'TW-007-26/27', 'three digits');
select tests.eq(public.format_bill_number('TW', 1200, '26/27'), 'TW-1200-26/27', 'bill 1000 and up keep every digit');

insert into tests.ctx values
  ('s1', tests.create_user('bn1@no.in', 'supplier', 'One')),
  ('s2', tests.create_user('bn2@no.in', 'supplier', 'Two')),
  ('a', tests.create_user('bna@no.in', 'customer', 'Arun')),
  ('b', tests.create_user('bnb@no.in', 'customer', 'Bala')),
  ('c', tests.create_user('bnc@no.in', 'customer', 'Chitra'));
select tests.login((select v from tests.ctx where k = 's1')); set role authenticated;
select public.register_supplier('One Waters', 'One', '9400000601', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 's2')); set role authenticated;
select public.register_supplier('Tamil water', 'Two', '9400000602', null, 'Hosur', 'Hosur', 40);
reset role;
select tests.login((select v from tests.ctx where k = 'a')); set role authenticated;
insert into tests.ctx select 'ca', (public.connect_to_supplier('Arun', '9400000610', '1 Main St', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'b')); set role authenticated;
insert into tests.ctx select 'cb', (public.connect_to_supplier('Bala', '9400000611', '2 Main St', null, tests.supplier_code(1), null, 0, 1)).id;
reset role;
select tests.login((select v from tests.ctx where k = 'c')); set role authenticated;
insert into tests.ctx select 'cc', (public.connect_to_supplier('Chitra', '9400000612', '3 Main St', null, tests.supplier_code(2), null, 0, 1)).id;
reset role;

select tests.eq((select invoice_prefix from public.supplier_settings where supplier_id = (select supplier_id from public.customers where id = (select v from tests.ctx where k = 'ca'))),
  'OW', 'new supplier gets a short name');

update public.customers set opening_balance = 100 where id in (select v from tests.ctx where k in ('ca', 'cb', 'cc'));
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'ca'), '2027-02-01', '2027-02-28', '2027-03-01');
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'cb'), '2027-02-01', '2027-02-28', '2027-03-02');
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'cc'), '2027-02-01', '2027-02-28', '2027-03-02');
select public.generate_invoice_for_customer((select v from tests.ctx where k = 'ca'), '2027-03-01', '2027-03-31', '2027-04-01');
select tests.eq((select array_agg(invoice_number order by invoice_date, invoice_number) from public.invoices
                 where supplier_id = (select supplier_id from public.customers where id = (select v from tests.ctx where k = 'ca'))),
  array['OW-001-26/27', 'OW-002-26/27', 'OW-001-27/28'], 'numbers count up and restart at 001 in April');
select tests.eq((select invoice_number from public.invoices where customer_id = (select v from tests.ctx where k = 'cc')),
  'TW-001-26/27', 'each supplier has its own series');
select tests.eq((select count(*) > 0 from public.notifications where message like 'Bill OW-001-27/28 %'),
  true, 'bill message shows the new number');

select tests.eq(public.next_bill_number('waterdrop', 'WD', '2030-05-01'), 'WD-001-30/31', 'Waterdrop bills start at 001');
select tests.eq(public.next_bill_number('waterdrop', 'WD', '2030-06-01'), 'WD-002-30/31', 'and count up');

-- Waterdrop GST: nothing until Waterdrop has a GSTIN, then 18% on top
select tests.eq((select rate from public.waterdrop_gst()), 0::numeric, 'no GSTIN: no GST on Waterdrop bills');
update public.platform_pricing set business_info = business_info || '{"gstin": "33ABCDE1234F1Z5"}' where id;
select tests.eq((select rate from public.waterdrop_gst()), 18::numeric, 'with GSTIN: 18% GST');
select tests.eq((select gstin from public.waterdrop_gst()), '33ABCDE1234F1Z5', 'GSTIN is read from business details');
select tests.eq((select tax_amount = round((total - tax_amount) * 18 / 100, 2) and seller_gstin = '33ABCDE1234F1Z5'
                 from public.generate_platform_invoice((select supplier_id from public.customers where id = (select v from tests.ctx where k = 'ca')), '2031-01-01')),
  true, 'supplier Waterdrop bill adds 18% GST on top');
update public.platform_pricing set business_info = business_info - 'gstin' where id;

-- First full month free
select tests.eq(public.trial_end_date(timestamptz '2027-02-01 10:00+05:30'), date '2027-02-28', 'join on the 1st: that month is free');
select tests.eq(public.trial_end_date(timestamptz '2027-01-28 10:00+05:30'), date '2027-02-28', 'join later: the next full month is free too');
select tests.eq(public.trial_end_date(timestamptz '2026-12-01 10:00+05:30') >= date '2026-12-31', true, 'earlier joiners keep their old trial');
