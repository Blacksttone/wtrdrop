-- =====================================================================
-- Waterdrop — delivery operations: on-duty team locations, new orders
-- auto-assigned to the nearest on-duty team member (owner if nobody is
-- on duty), reassignment, team list and the morning load sheet.
-- =====================================================================

create table public.staff_locations (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  latitude double precision not null check (latitude between -90 and 90),
  longitude double precision not null check (longitude between -180 and 180),
  accuracy_m integer check (accuracy_m between 0 and 100000),
  on_duty boolean not null default true,
  updated_at timestamptz not null default now()
);
create index staff_locations_supplier_idx on public.staff_locations (supplier_id);
alter table public.staff_locations enable row level security;
create policy staff_locations_team_read on public.staff_locations for select to authenticated
  using (supplier_id = public.my_supplier_id());

alter table public.orders add column assigned_to uuid references public.profiles (id);
alter table public.orders add column assigned_at timestamptz;
create index orders_assigned_idx on public.orders (assigned_to, status);

-- Great-circle distance in km.
create or replace function public.distance_km(lat1 double precision, lng1 double precision,
                                              lat2 double precision, lng2 double precision) returns double precision
language sql immutable set search_path = public as $$
  select 6371 * 2 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)));
$$;

-- Everyone who delivers for a supplier: the owner and active co-workers.
create or replace function public.supplier_team_ids(p_supplier_id uuid) returns setof uuid
language sql stable security definer set search_path = public as $$
  select owner_id from public.suppliers where id = p_supplier_id
  union
  select user_id from public.supplier_staff where supplier_id = p_supplier_id and status = 'active';
$$;

-- Team member shares where they are while the app is open and they are on duty.
create or replace function public.update_my_location(p_latitude double precision, p_longitude double precision,
                                                    p_accuracy_m integer default null, p_on_duty boolean default true)
returns void
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.my_supplier_id();
begin
  if v_sid is null then
    raise exception 'Supplier account required' using errcode = '42501';
  end if;
  insert into public.staff_locations (user_id, supplier_id, latitude, longitude, accuracy_m, on_duty, updated_at)
  values (auth.uid(), v_sid, p_latitude, p_longitude, least(greatest(round(p_accuracy_m), 0), 100000), coalesce(p_on_duty, true), now())
  on conflict (user_id) do update set supplier_id = excluded.supplier_id, latitude = excluded.latitude,
    longitude = excluded.longitude, accuracy_m = excluded.accuracy_m, on_duty = excluded.on_duty, updated_at = now();
end $$;

create or replace function public.set_my_duty(p_on_duty boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.my_supplier_id() is null then
    raise exception 'Supplier account required' using errcode = '42501';
  end if;
  update public.staff_locations set on_duty = p_on_duty, updated_at = now() where user_id = auth.uid();
end $$;

-- Who should take this order: the nearest on-duty team member (seen in the last 30 minutes),
-- then the one with the fewest open orders; nobody on duty → the owner.
create or replace function public.pick_delivery_person(p_supplier_id uuid, p_customer_id uuid) returns uuid
language sql stable security definer set search_path = public as $$
  with c as (select latitude, longitude from public.customers where id = p_customer_id),
  team as (
    select l.user_id, l.latitude, l.longitude,
           (select count(*) from public.orders o where o.assigned_to = l.user_id
              and o.status in ('pending', 'accepted', 'preparing', 'out_for_delivery')) as open_orders
    from public.staff_locations l
    where l.supplier_id = p_supplier_id and l.on_duty and l.updated_at > now() - interval '30 minutes'
      and l.user_id in (select public.supplier_team_ids(p_supplier_id))
  )
  select coalesce(
    (select t.user_id from team t left join c on true
      order by case when c.latitude is null then 0 else public.distance_km(t.latitude, t.longitude, c.latitude, c.longitude) end,
               t.open_orders, t.user_id
      limit 1),
    (select owner_id from public.suppliers where id = p_supplier_id));
$$;

create or replace function public.orders_auto_assign() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assigned_to is null then
    new.assigned_to := public.pick_delivery_person(new.supplier_id, new.customer_id);
    new.assigned_at := now();
  end if;
  return new;
end $$;
create trigger orders_auto_assign before insert on public.orders
  for each row execute function public.orders_auto_assign();

-- Tell a co-worker (the owner already gets every new order).
create or replace function public.orders_notify_assignee() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_owner uuid; v_name text;
begin
  if new.assigned_to is null or (tg_op = 'UPDATE' and new.assigned_to is not distinct from old.assigned_to) then
    return new;
  end if;
  select owner_id into v_owner from public.suppliers where id = new.supplier_id;
  if new.assigned_to = v_owner and tg_op = 'INSERT' then
    return new;
  end if;
  select customer_name into v_name from public.customers where id = new.customer_id;
  perform public.notify(new.assigned_to, 'new_order', 'info', format('New delivery: %s', v_name),
    format('%s cans for %s. It is in your list.', new.quantity, v_name),
    '/supplier/orders', jsonb_build_object('order_id', new.id), 'assign:' || new.id || ':' || new.assigned_to);
  return new;
end $$;
create trigger orders_notify_assignee after insert or update of assigned_to on public.orders
  for each row execute function public.orders_notify_assignee();

-- Owner / manager moves an order to someone else.
create or replace function public.assign_order(p_order_id uuid, p_user_id uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  o public.orders;
begin
  select * into o from public.orders where id = p_order_id;
  if v_sid is null or o.id is null or o.supplier_id <> v_sid then
    raise exception 'Only the owner or a manager can assign orders' using errcode = '42501';
  end if;
  if p_user_id not in (select public.supplier_team_ids(v_sid)) then
    raise exception 'That person is not in your team' using errcode = '22023';
  end if;
  update public.orders set assigned_to = p_user_id, assigned_at = now() where id = o.id returning * into o;
  perform public.write_audit('order.assigned', 'order', o.id, v_sid, jsonb_build_object('to', p_user_id));
  return o;
end $$;

-- Team list for every member: name, role, on duty, last seen, open orders.
create or replace function public.supplier_team()
returns table (user_id uuid, name text, role text, on_duty boolean, last_seen timestamptz,
               latitude double precision, longitude double precision, open_orders integer)
language sql stable security definer set search_path = public as $$
  with t as (
    select s.owner_id as user_id, p.full_name as name, 'owner'::text as role
      from public.suppliers s join public.profiles p on p.id = s.owner_id where s.id = public.my_supplier_id()
    union all
    select st.user_id, st.staff_name, st.role::text from public.supplier_staff st
     where st.supplier_id = public.my_supplier_id() and st.status = 'active'
  )
  select t.user_id, t.name, t.role,
         coalesce(l.on_duty and l.updated_at > now() - interval '30 minutes', false), l.updated_at,
         l.latitude, l.longitude,
         (select count(*)::int from public.orders o where o.assigned_to = t.user_id
            and o.status in ('pending', 'accepted', 'preparing', 'out_for_delivery'))
  from t left join public.staff_locations l on l.user_id = t.user_id
  order by case t.role when 'owner' then 0 when 'manager' then 1 else 2 end, t.name;
$$;

-- Morning load sheet: open orders due by the given day, per team member.
create or replace function public.supplier_load_sheet(p_date date default null)
returns table (user_id uuid, orders integer, full_cans integer, empty_cans_expected integer)
language sql stable security definer set search_path = public as $$
  with o as (
    select o.assigned_to, o.quantity, o.customer_id
    from public.orders o
    where o.supplier_id = public.my_supplier_id()
      and o.status in ('pending', 'accepted', 'preparing', 'out_for_delivery')
      and coalesce(o.scheduled_date, o.requested_delivery_date, coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date))
          <= coalesce(p_date, (now() at time zone 'Asia/Kolkata')::date)
  )
  select o.assigned_to, count(*)::int, sum(o.quantity)::int,
         sum(least(o.quantity, greatest(public.cans_out(o.customer_id) - coalesce(s.current_stock, 0), 0)))::int
  from o left join public.customer_stock s on s.customer_id = o.customer_id
  group by o.assigned_to;
$$;

-- Assign today's open orders that have nobody yet (orders placed before this feature).
update public.orders set assigned_to = (select owner_id from public.suppliers where id = orders.supplier_id), assigned_at = now()
 where assigned_to is null and status in ('pending', 'accepted', 'preparing', 'out_for_delivery');

do $$
declare f text;
begin
  foreach f in array array['public.update_my_location(double precision, double precision, integer, boolean)',
                           'public.set_my_duty(boolean)', 'public.assign_order(uuid, uuid)',
                           'public.supplier_team()', 'public.supplier_load_sheet(date)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['public.supplier_team_ids(uuid)', 'public.pick_delivery_person(uuid, uuid)',
                           'public.orders_auto_assign()', 'public.orders_notify_assignee()'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
end $$;
