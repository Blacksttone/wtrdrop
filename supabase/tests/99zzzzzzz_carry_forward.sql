-- Waterdrop bill not paid by the 15th moves onto the next month's bill
update public.platform_pricing set trial_days = 0;
insert into tests.ctx values ('cf', tests.create_user('cf@carry.in', 'supplier', 'Carry'));
select tests.login((select v from tests.ctx where k = 'cf')); set role authenticated;
insert into tests.ctx select 'cfs', (public.register_supplier('Carry Waters', 'Carry', '9400000701', null, 'Hosur', 'Hosur', 40)).id;
reset role;
update public.suppliers set created_at = now() - interval '400 days' where id = (select v from tests.ctx where k = 'cfs');
insert into public.platform_invoices (supplier_id, invoice_number, month, subscription_fee, total, status, due_date)
values ((select v from tests.ctx where k = 'cfs'), 'CF-OLD', (date_trunc('month', current_date) - interval '3 months')::date, 99, 99, 'unpaid', current_date - 30);
select tests.eq((select carried_forward from public.generate_platform_invoice((select v from tests.ctx where k = 'cfs'), (date_trunc('month', current_date) - interval '1 month')::date)),
  99::numeric, 'unpaid bill past the 15th is carried forward');
select tests.eq((select status from public.platform_invoices where invoice_number = 'CF-OLD'), 'carried', 'old bill is closed as carried');
select tests.eq((select total >= 99 from public.platform_invoices where supplier_id = (select v from tests.ctx where k = 'cfs') and month = (date_trunc('month', current_date) - interval '1 month')::date),
  true, 'new bill includes the old amount');
select tests.eq((select carried_forward from public.generate_platform_invoice((select v from tests.ctx where k = 'cfs'), (date_trunc('month', current_date) - interval '1 month')::date)),
  99::numeric, 'making the bill again does not add it twice');

-- Supplier is told when a customer cancels a join request
insert into tests.ctx values ('rc', tests.create_user('rc@cancel.in', 'customer', 'Ravi'));
select tests.login((select v from tests.ctx where k = 'rc')); set role authenticated;
insert into tests.ctx select 'rca', (public.create_customer_account('Ravi Home', 'home')).id;
insert into tests.ctx select 'rcr', (public.request_supplier_connection((select v from tests.ctx where k = 'rca'), (select v from tests.ctx where k = 'cfs'),
  'Ravi', '9400000710', '9 Lake Rd')).id;
select public.cancel_connection_request((select v from tests.ctx where k = 'rcr'));
reset role;
select tests.eq((select count(*)::int from public.notifications where user_id = (select v from tests.ctx where k = 'cf') and title = 'Customer request cancelled'), 1,
  'supplier is told the request was cancelled');
