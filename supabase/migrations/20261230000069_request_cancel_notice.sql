-- When a customer cancels a join request, tell the supplier (they already got the "New customer request" alert).
create or replace function public.cancel_connection_request(p_request_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.supplier_connection_requests;
  v_owner uuid;
  v_name text;
begin
  select * into r from public.supplier_connection_requests where id = p_request_id for update;
  if r.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  perform public.require_account_admin(r.account_id);
  if r.status <> 'pending' then
    raise exception 'Request already %', r.status using errcode = '22023';
  end if;
  update public.supplier_connection_requests set status = 'cancelled', decided_at = now() where id = r.id;
  select owner_id into v_owner from public.suppliers where id = r.supplier_id;
  select name into v_name from public.customer_accounts where id = r.account_id;
  perform public.notify(v_owner, 'account', 'info', 'Customer request cancelled',
    format('%s cancelled their request for water delivery at %s. No action needed.', coalesce(v_name, r.contact_name), r.address),
    '/supplier/customers?tab=requests', jsonb_build_object('request_id', r.id));
end $$;
