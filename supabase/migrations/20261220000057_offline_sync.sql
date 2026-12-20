-- Offline mode for delivery staff: deliveries (and cash) saved on the phone without network are
-- sent later with a reference made on the phone. Sending the same reference twice does nothing more.

alter table public.deliveries add column client_ref text unique check (client_ref is null or char_length(client_ref) <= 64);
alter table public.payments add column client_ref text unique check (client_ref is null or char_length(client_ref) <= 64);

create or replace function public.sync_offline_delivery(
  p_ref text, p_customer_id uuid, p_order_id uuid, p_expected integer, p_full integer, p_empty integer,
  p_date date, p_cash numeric default 0, p_notes text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  d public.deliveries;
  pay public.payments;
  o public.orders;
begin
  if p_ref is null or char_length(p_ref) not between 8 and 64 then
    raise exception 'Bad offline reference' using errcode = '22023';
  end if;
  if p_date is null or p_date < public.supplier_local_date() - 7 then
    raise exception 'Saved offline more than 7 days ago — record it again' using errcode = '22023';
  end if;
  select * into d from public.deliveries where client_ref = p_ref;
  if d.id is not null then
    return jsonb_build_object('delivery_id', d.id, 'duplicate', true);
  end if;
  if p_order_id is not null then
    select * into o from public.orders where id = p_order_id and supplier_id = v_sid;
    if o.id is not null and o.status = 'pending' then
      perform public.update_order_status(o.id, 'accepted', p_date, null);
    elsif o.id is not null and o.status not in ('accepted', 'preparing', 'out_for_delivery') then
      p_order_id := null;  -- order already closed meanwhile: save as a direct delivery
    end if;
  end if;
  d := public.record_delivery(p_customer_id, coalesce(p_expected, p_full), p_full, p_date, p_order_id,
                              coalesce(nullif(trim(p_notes), ''), 'Saved offline on the phone'), coalesce(p_empty, 0));
  update public.deliveries set client_ref = p_ref where id = d.id;
  if coalesce(p_cash, 0) > 0 then
    pay := public.collect_cash(p_customer_id, p_cash, 'Cash collected at delivery (saved offline)');
    update public.payments set client_ref = p_ref, payment_date = p_date where id = pay.id;
  end if;
  return jsonb_build_object('delivery_id', d.id, 'payment_id', pay.id, 'duplicate', false);
end $$;
revoke execute on function public.sync_offline_delivery(text, uuid, uuid, integer, integer, integer, date, numeric, text) from public, anon;
grant execute on function public.sync_offline_delivery(text, uuid, uuid, integer, integer, integer, date, numeric, text) to authenticated;
