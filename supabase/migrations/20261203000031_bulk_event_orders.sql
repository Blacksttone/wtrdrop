-- =====================================================================
-- Waterdrop — bulk orders for functions and events (weddings, parties,
-- office events…): many cans, an event name, its own delivery address and
-- a contact number for the day.
-- =====================================================================

alter table public.orders
  add column event_name text check (event_name is null or char_length(event_name) between 1 and 80),
  add column event_address text check (event_address is null or char_length(event_address) between 5 and 300),
  add column contact_phone text check (contact_phone is null or contact_phone ~ '^[0-9+ ()-]{6,20}$');

create or replace function public.place_bulk_order(
  p_customer_id uuid,
  p_quantity integer,
  p_date date,
  p_event_name text,
  p_event_address text default null,
  p_contact_phone text default null,
  p_instructions text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  c public.customers := public.customer_for_actor(p_customer_id, false);
  v_status public.supplier_status;
  v_owner uuid;
  v_today date := public.customer_local_date(p_customer_id);
  v_address text := nullif(trim(coalesce(p_event_address, '')), '');
  v_phone text := nullif(trim(coalesce(p_contact_phone, '')), '');
  o public.orders;
begin
  if c.status <> 'active' then
    raise exception 'Your customer account is inactive' using errcode = '42501';
  end if;
  select status, owner_id into v_status, v_owner from public.suppliers where id = c.supplier_id;
  if v_status <> 'active' then
    raise exception 'Your supplier is not accepting orders right now' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 2 or p_quantity > 1000 then
    raise exception 'A bulk order is between 2 and 1000 cans' using errcode = '22023';
  end if;
  if p_date is null or p_date < v_today or p_date > v_today + 90 then
    raise exception 'Choose a day within the next 90 days' using errcode = '22023';
  end if;
  if nullif(trim(coalesce(p_event_name, '')), '') is null then
    raise exception 'Say what the water is for (e.g. Wedding)' using errcode = '22023';
  end if;
  if (select count(*) from public.orders where customer_id = c.id and status = 'pending') >= 5 then
    raise exception 'You already have 5 pending orders. Wait for your supplier to respond.' using errcode = '22023';
  end if;

  insert into public.orders (supplier_id, customer_id, quantity, is_bulk, requested_delivery_date, delivery_instructions,
                             created_by, event_name, event_address, contact_phone)
  values (c.supplier_id, c.id, p_quantity, true, p_date, nullif(trim(coalesce(p_instructions, '')), ''),
          auth.uid(), left(trim(p_event_name), 80), left(coalesce(v_address, c.address), 300), v_phone)
  returning * into o;

  insert into public.order_status_history (order_id, from_status, to_status, changed_by, reason)
  values (o.id, null, 'pending', auth.uid(), 'Bulk order: ' || o.event_name);

  perform public.notify(v_owner, 'new_order', 'warning',
    format('Bulk order: %s cans for %s', o.quantity, o.event_name),
    format('%s needs %s cans on %s for %s at %s.%s', c.customer_name, o.quantity, to_char(o.requested_delivery_date, 'DD Mon'),
           o.event_name, o.event_address, coalesce(' Contact ' || o.contact_phone || '.', '')),
    '/supplier/orders', jsonb_build_object('order_id', o.id));
  return o;
end $$;

revoke execute on function public.place_bulk_order(uuid, integer, date, text, text, text, text) from public, anon;
grant execute on function public.place_bulk_order(uuid, integer, date, text, text, text, text) to authenticated, service_role;
