-- First scan of a customer's QR: the supplier confirms "QR sticker pasted" (or "Not now").
--  * The scan no longer marks the sticker delivered by itself.
--  * Confirm → delivered, and the customer is told it is pasted at their place.
--  * Not now → stays "to paste"; the question is not asked again on later scans
--    (the supplier can still tap "Pasted at home" in the QR stickers tab).

alter table public.qr_sticker_orders add column paste_asked_at timestamptz;

create or replace function public.mark_customer_qr_verified(p_customer_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_supplier_member();
begin
  update public.customers set qr_verified_at = coalesce(qr_verified_at, now())
  where id = p_customer_id and supplier_id = v_sid;
  if not found then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
end $$;

-- The open sticker order to ask about on this scan (null when nothing to ask).
create or replace function public.qr_paste_question(p_customer_id uuid)
returns public.qr_sticker_orders
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  select * into o from public.qr_sticker_orders
   where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer'
     and status in ('requested', 'printing', 'shipped') and paste_asked_at is null;
  return o;
end $$;
revoke execute on function public.qr_paste_question(uuid) from public, anon;
grant execute on function public.qr_paste_question(uuid) to authenticated;

-- The supplier's answer.
create or replace function public.answer_qr_pasted(p_customer_id uuid, p_pasted boolean)
returns public.qr_sticker_orders
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  o public.qr_sticker_orders;
begin
  if p_pasted then
    update public.qr_sticker_orders set status = 'delivered', delivered_at = now(), updated_at = now(), paste_asked_at = coalesce(paste_asked_at, now())
     where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'printing', 'shipped')
    returning * into o;
    if o.id is not null then perform public.qr_order_tell(o); end if;
  else
    update public.qr_sticker_orders set paste_asked_at = now(), updated_at = now()
     where customer_id = p_customer_id and supplier_id = v_sid and kind = 'customer' and status in ('requested', 'printing', 'shipped')
    returning * into o;
  end if;
  return o;
end $$;
revoke execute on function public.answer_qr_pasted(uuid, boolean) from public, anon;
grant execute on function public.answer_qr_pasted(uuid, boolean) to authenticated;

-- Customer's "delivered" message now says it is pasted at their place.
create or replace function public.qr_order_tell(o public.qr_sticker_orders) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
  v_msg text;
  v_title text;
begin
  if o.kind = 'supplier' then
    v_msg := case o.status
      when 'printing' then 'Waterdrop is printing your QR board.'
      when 'shipped' then 'Your Waterdrop QR board is on the way to you.'
      when 'delivered' then 'Your Waterdrop QR board is delivered. Put it up where customers can scan it.'
      else 'Your QR board order was cancelled.' end;
    for v_user in select public.qr_supplier_people(o.supplier_id) loop
      perform public.notify(v_user, 'qr_sticker', 'info', 'QR board update', v_msg, '/supplier/customers?tab=qr',
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  else
    v_title := case when o.status = 'delivered' then 'QR sticker pasted' else 'QR sticker update' end;
    v_msg := case o.status
      when 'printing' then 'Your Waterdrop QR sticker is being printed.'
      when 'shipped' then 'Your QR sticker is on the way. Your water supplier will paste it at your place.'
      when 'delivered' then 'Your water supplier pasted your Waterdrop QR sticker at your place. They scan it after each refill.'
      else 'Your QR sticker order was cancelled.' end;
    for v_user in select public.qr_customer_people(o.customer_id) loop
      perform public.notify(v_user, 'qr_sticker', case when o.status = 'delivered' then 'success' else 'info' end, v_title, v_msg, '/app/settings',
        jsonb_build_object('qr_order_id', o.id), 'qr_st:' || o.id || ':' || o.status || ':' || v_user);
    end loop;
  end if;
end $$;
revoke execute on function public.qr_order_tell(public.qr_sticker_orders) from public, anon, authenticated;
