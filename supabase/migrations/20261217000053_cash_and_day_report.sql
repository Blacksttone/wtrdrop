-- Cash collected at the door (any team member, incl. delivery staff) + each person's day report.

-- Delivery staff can't use record_payment (owner / manager only). This is cash only, today only,
-- and is recorded under the person who took the money, so the day report shows it.
create or replace function public.collect_cash(p_customer_id uuid, p_amount numeric, p_note text default null)
returns public.payments
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  c public.customers;
  p public.payments;
begin
  select * into c from public.customers where id = p_customer_id and supplier_id = v_sid;
  if c.id is null then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Amount must be between 1 and 100000' using errcode = '22023';
  end if;
  insert into public.payments (supplier_id, customer_id, amount, payment_method, payment_date, status, recorded_by, notes)
  values (v_sid, c.id, round(p_amount, 2), 'cash', public.supplier_local_date(), 'pending', auth.uid(),
          left(coalesce(nullif(trim(p_note), ''), 'Cash collected at delivery'), 500))
  returning * into p;
  return public.finalize_payment(p.id, auth.uid());
end $$;
revoke execute on function public.collect_cash(uuid, numeric, text) from public, anon;
grant execute on function public.collect_cash(uuid, numeric, text) to authenticated;

-- One person's day: deliveries, full cans given, empty cans taken back, cash taken.
-- Delivery staff see only their own day; owner / manager can pick any team member.
create or replace function public.my_day_report(p_date date default null, p_user_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  v_user uuid := coalesce(p_user_id, auth.uid());
  v_date date := coalesce(p_date, public.supplier_local_date());
  v_del jsonb;
  v_cash jsonb;
begin
  if v_user <> auth.uid() and public.my_supplier_role() not in ('owner', 'manager') then
    raise exception 'You can only see your own day' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', d.id, 'customer_id', d.customer_id, 'customer_name', c.customer_name, 'address', c.address,
           'full', d.actual_quantity, 'empty', d.empty_cans_collected, 'status', d.status, 'at', d.created_at)
           order by d.created_at), '[]'::jsonb)
    into v_del
    from public.deliveries d join public.customers c on c.id = d.customer_id
   where d.supplier_id = v_sid and d.created_by = v_user and d.delivery_date = v_date and d.status <> 'cancelled';
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'customer_id', p.customer_id, 'customer_name', c.customer_name, 'amount', p.amount, 'at', p.created_at)
           order by p.created_at), '[]'::jsonb)
    into v_cash
    from public.payments p join public.customers c on c.id = p.customer_id
   where p.supplier_id = v_sid and p.recorded_by = v_user and p.payment_method = 'cash'
     and p.payment_date = v_date and p.status = 'succeeded';
  return jsonb_build_object(
    'date', v_date,
    'deliveries', jsonb_array_length(v_del),
    'full_cans', (select coalesce(sum((x ->> 'full')::int), 0) from jsonb_array_elements(v_del) x),
    'empty_cans', (select coalesce(sum((x ->> 'empty')::int), 0) from jsonb_array_elements(v_del) x),
    'cash', (select coalesce(sum((x ->> 'amount')::numeric), 0) from jsonb_array_elements(v_cash) x),
    'delivery_list', v_del,
    'cash_list', v_cash);
end $$;
revoke execute on function public.my_day_report(date, uuid) from public, anon;
grant execute on function public.my_day_report(date, uuid) to authenticated;
