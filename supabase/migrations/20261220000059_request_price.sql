-- Accepting a customer's join request now sets that customer's price per can.
drop function if exists public.decide_connection_request(uuid, boolean, text);

create or replace function public.decide_connection_request(p_request_id uuid, p_approve boolean, p_reason text default null, p_can_price numeric default null)
returns public.supplier_connection_requests
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_active_supplier();
  r public.supplier_connection_requests;
  c public.customers;
  a public.customer_accounts;
  m record;
begin
  select * into r from public.supplier_connection_requests where id = p_request_id and supplier_id = v_sid for update;
  if r.id is null then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'Request already %', r.status using errcode = '23505';
  end if;
  if not p_approve and (p_reason is null or char_length(trim(p_reason)) < 3) then
    raise exception 'Please give a reason (shown to the customer)' using errcode = '22023';
  end if;
  if p_approve and p_can_price is not null and (p_can_price < 0 or p_can_price > 100000) then
    raise exception 'Enter a valid price per can' using errcode = '22023';
  end if;
  if p_approve then
    c := public.create_branch(r.account_id, r.supplier_id, r.branch_name, r.contact_name, r.phone, r.address,
                              r.delivery_instructions, r.household_type, r.members_count, r.opening_stock,
                              r.daily_consumption, r.requested_by);
    if p_can_price is not null then
      update public.customers set can_price = round(p_can_price, 2) where id = c.id returning * into c;
    end if;
  end if;
  update public.supplier_connection_requests set
    status = case when p_approve then 'approved' else 'rejected' end, reason = nullif(trim(coalesce(p_reason, '')), ''),
    customer_id = c.id, decided_by = auth.uid(), decided_at = now()
  where id = r.id returning * into r;
  select * into a from public.customer_accounts where id = r.account_id;
  for m in select user_id from public.customer_account_members
           where account_id = r.account_id and status = 'active' and role in ('owner', 'admin') loop
    perform public.notify(m.user_id, 'account', case when p_approve then 'success' else 'warning' end,
      case when p_approve then 'Supplier accepted your request' else 'Supplier declined your request' end,
      case when p_approve then format('%s will now deliver to %s. Price: ₹%s per can.', (select business_name from public.suppliers where id = v_sid), r.address, public.effective_can_price(c.id))
           else format('%s could not accept the request for %s: %s', (select business_name from public.suppliers where id = v_sid),
                       r.address, r.reason) end,
      '/app/branches', jsonb_build_object('request_id', r.id));
  end loop;
  perform public.write_audit(case when p_approve then 'customer.request_approved' else 'customer.request_rejected' end,
                             'supplier_connection_request', r.id, v_sid, jsonb_build_object('reason', r.reason));
  return r;
end $$;

revoke all on function public.decide_connection_request(uuid, boolean, text, numeric) from public, anon;
grant execute on function public.decide_connection_request(uuid, boolean, text, numeric) to authenticated, service_role;
