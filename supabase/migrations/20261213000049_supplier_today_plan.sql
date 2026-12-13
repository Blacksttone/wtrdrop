-- =====================================================================
-- Waterdrop — supplier "Today's water plan".
-- How many cans customers need today, how many are delivered, how many
-- full cans are loaded on the vehicle (and still on it), how many more to
-- load, empties to collect, customers likely to need water soon, and a
-- list of missing details (no person assigned, no phone, short address,
-- no map location, nothing loaded yet).
-- Each vehicle load (trip) is one row; a person can load more than once a day.
-- =====================================================================
create table if not exists public.vehicle_loads (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  load_date date not null,
  full_cans integer not null check (full_cans between 1 and 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists vehicle_loads_day_idx on public.vehicle_loads (supplier_id, load_date);
alter table public.vehicle_loads enable row level security;
drop policy if exists vehicle_loads_read on public.vehicle_loads;
create policy vehicle_loads_read on public.vehicle_loads for select to authenticated
  using (supplier_id = public.my_supplier_id());
revoke insert, update, delete on public.vehicle_loads from anon, authenticated;

create or replace function public.supplier_local_date() returns date
language sql stable as $$ select (now() at time zone 'Asia/Kolkata')::date $$;

-- Add a load: "I put N full cans on the vehicle". Owner/manager can record it for a team member.
create or replace function public.record_vehicle_load(p_full_cans integer, p_user_id uuid default null, p_date date default null)
returns public.vehicle_loads
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_active_supplier();
  v_user uuid := coalesce(p_user_id, auth.uid());
  r public.vehicle_loads;
begin
  if p_full_cans is null or p_full_cans not between 1 and 1000 then
    raise exception 'Enter between 1 and 1000 cans' using errcode = '22023';
  end if;
  if v_user <> auth.uid() and public.my_supplier_role() not in ('owner', 'manager') then
    raise exception 'Only the owner or a manager can record a load for someone else' using errcode = '42501';
  end if;
  if v_user <> auth.uid() and v_user not in (select public.supplier_team_ids(v_sid)) then
    raise exception 'That person is not in your team' using errcode = '42501';
  end if;
  insert into public.vehicle_loads (supplier_id, user_id, load_date, full_cans, created_by)
  values (v_sid, v_user, coalesce(p_date, public.supplier_local_date()), p_full_cans, auth.uid())
  returning * into r;
  return r;
end $$;

-- Undo a wrong load entry (own entry, or owner/manager).
create or replace function public.remove_vehicle_load(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_active_supplier();
begin
  delete from public.vehicle_loads
   where id = p_id and supplier_id = v_sid
     and (user_id = auth.uid() or created_by = auth.uid() or public.my_supplier_role() in ('owner', 'manager'));
  if not found then raise exception 'Load not found' using errcode = 'P0002'; end if;
end $$;

create or replace function public.supplier_today(p_date date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.my_supplier_id();
  v_day date := coalesce(p_date, public.supplier_local_date());
  v jsonb;
begin
  if v_sid is null then raise exception 'Supplier account required' using errcode = '42501'; end if;
  with open_o as (
    select o.id, o.customer_id, o.quantity, o.status, o.assigned_to
      from public.orders o
     where o.supplier_id = v_sid and o.status in ('pending', 'accepted', 'preparing', 'out_for_delivery')
       and coalesce(o.scheduled_date, o.requested_delivery_date, v_day) <= v_day
       -- Already handed over (waiting for the customer to confirm) is not "to deliver" any more.
       and not exists (select 1 from public.deliveries d where d.order_id = o.id and d.status <> 'cancelled')
  ), dl as (
    select d.created_by, d.actual_quantity, d.empty_cans_collected
      from public.deliveries d
     where d.supplier_id = v_sid and d.delivery_date = v_day and d.status <> 'cancelled'
  ), ld as (
    select user_id, sum(full_cans)::int as cans, count(*)::int as trips
      from public.vehicle_loads where supplier_id = v_sid and load_date = v_day group by user_id
  ), team as (
    select s.owner_id as user_id, coalesce(p.full_name, 'Owner') as name, 'owner'::text as role
      from public.suppliers s join public.profiles p on p.id = s.owner_id where s.id = v_sid
    union all
    select st.user_id, st.staff_name, st.role::text from public.supplier_staff st
     where st.supplier_id = v_sid and st.status = 'active'
  ), people as (
    select t.user_id, t.name, t.role,
           (select count(*) from open_o where assigned_to = t.user_id)::int as orders,
           coalesce((select sum(quantity) from open_o where assigned_to = t.user_id), 0)::int as cans,
           coalesce((select cans from ld where ld.user_id = t.user_id), 0) as loaded,
           coalesce((select trips from ld where ld.user_id = t.user_id), 0) as trips,
           coalesce((select sum(actual_quantity) from dl where created_by = t.user_id), 0)::int as delivered
      from team t
  ), likely as (
    -- No order yet, but running out by tomorrow.
    select c.id, public.usual_refill_quantity(c.id) as cans
      from public.customers c join public.customer_stock s on s.customer_id = c.id
     where c.supplier_id = v_sid and c.status = 'active' and c.blocked_at is null and s.has_opening_stock
       and (s.current_stock <= 1 or s.predicted_empty_date <= v_day + 1)
       and not exists (select 1 from public.orders o where o.customer_id = c.id
                        and o.status in ('pending', 'accepted', 'preparing', 'out_for_delivery'))
  ), issues as (
    select * from (
      select 1 as ord, 'unassigned' as kind, o.id as order_id, c.id as customer_id, c.customer_name || coalesce(' · ' || c.branch_name, '') as name,
             format('%s cans — nobody is assigned to deliver', o.quantity) as detail
        from open_o o join public.customers c on c.id = o.customer_id where o.assigned_to is null
      union all
      select 2, 'not_accepted', o.id, c.id, c.customer_name || coalesce(' · ' || c.branch_name, ''), format('%s cans — order not accepted yet', o.quantity)
        from open_o o join public.customers c on c.id = o.customer_id where o.status = 'pending'
      union all
      select 3, 'no_phone', null, c.id, c.customer_name || coalesce(' · ' || c.branch_name, ''), 'No phone number to call'
        from public.customers c left join public.profiles p on p.id = c.user_id
       where c.id in (select customer_id from open_o) and coalesce(nullif(c.phone, ''), nullif(p.phone, '')) is null
      union all
      select 4, 'short_address', null, c.id, c.customer_name || coalesce(' · ' || c.branch_name, ''), 'Address is too short to find the place'
        from public.customers c
       where c.id in (select customer_id from open_o)
         and (char_length(btrim(c.address)) < 12 or btrim(c.address) !~ '[\s,]')
      union all
      select 5, 'no_location', null, c.id, c.customer_name || coalesce(' · ' || c.branch_name, ''), 'No map location saved'
        from public.customers c where c.id in (select customer_id from open_o) and c.latitude is null
      union all
      select 6, 'not_loaded', null, null, pe.name, format('%s cans to deliver but nothing loaded on the vehicle yet', pe.cans)
        from people pe where pe.cans > 0 and pe.loaded = 0
    ) x order by ord, name limit 40
  )
  select jsonb_build_object(
    'date', v_day,
    'orders', (select count(*) from open_o),
    'cans_needed', coalesce((select sum(quantity) from open_o), 0),
    'not_accepted', (select count(*) from open_o where status = 'pending'),
    'delivered_count', (select count(*) from dl),
    'delivered_cans', coalesce((select sum(actual_quantity) from dl), 0),
    'empties_collected', coalesce((select sum(empty_cans_collected) from dl), 0),
    'empties_expected', coalesce((select sum(least(o.quantity, greatest(public.cans_out(o.customer_id) - coalesce(s.current_stock, 0), 0)))
                                    from open_o o left join public.customer_stock s on s.customer_id = o.customer_id), 0),
    'loaded', coalesce((select sum(cans) from ld), 0),
    'likely_customers', (select count(*) from likely),
    'likely_cans', coalesce((select sum(cans) from likely), 0),
    'people', coalesce((select jsonb_agg(jsonb_build_object('user_id', user_id, 'name', name, 'role', role, 'orders', orders,
                          'cans', cans, 'loaded', loaded, 'trips', trips, 'delivered', delivered,
                          'on_vehicle', greatest(loaded - delivered, 0)) order by (role = 'owner') desc, name)
                         from people where orders > 0 or loaded > 0 or delivered > 0), '[]'::jsonb),
    'issues', coalesce((select jsonb_agg(jsonb_build_object('kind', kind, 'order_id', order_id, 'customer_id', customer_id,
                          'name', name, 'detail', detail)) from issues), '[]'::jsonb)
  ) into v;
  -- On the vehicle now = loaded − delivered today (never below 0); then what is still short.
  v := v || jsonb_build_object('on_vehicle', greatest((v ->> 'loaded')::int - (v ->> 'delivered_cans')::int, 0));
  v := v || jsonb_build_object(
    'load_more', greatest((v ->> 'cans_needed')::int - (v ->> 'on_vehicle')::int, 0),
    'spare', greatest((v ->> 'on_vehicle')::int - (v ->> 'cans_needed')::int, 0));
  return v;
end $$;

revoke execute on function public.record_vehicle_load(integer, uuid, date) from public, anon;
grant execute on function public.record_vehicle_load(integer, uuid, date) to authenticated;
revoke execute on function public.remove_vehicle_load(uuid) from public, anon;
grant execute on function public.remove_vehicle_load(uuid) to authenticated;
revoke execute on function public.supplier_today(date) from public, anon;
grant execute on function public.supplier_today(date) to authenticated;
