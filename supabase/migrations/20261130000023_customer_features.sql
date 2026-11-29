-- =====================================================================
-- Waterdrop — customer features: automatic refill schedule, complaints
-- and delivery ratings, water quality information from the supplier.
-- =====================================================================

alter table public.notifications drop constraint notifications_notification_type_check;
alter table public.notifications add constraint notifications_notification_type_check check (notification_type in (
  'low_stock', 'critical_stock', 'order_recommended', 'new_order', 'order_accepted', 'order_status',
  'delivery_scheduled', 'delivery_confirmation_required', 'delivery_confirmed', 'delivery_shortage',
  'bill_generated', 'payment_due', 'payment_overdue', 'payment_received', 'payment_submitted',
  'correction_request', 'account', 'system', 'stock_check', 'auto_refill', 'feedback'
));

-- ---------------------------------------------------------------------
-- 1. Automatic refill: "every Mon and Thu, 4 cans"
-- ---------------------------------------------------------------------
create table public.refill_schedules (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  quantity integer not null check (quantity between 1 and 1000),
  active boolean not null default true,
  skip_until date,
  last_run_date date,
  updated_by uuid references public.profiles (id),
  updated_at timestamptz not null default now()
);
alter table public.refill_schedules enable row level security;
create policy refill_schedules_read on public.refill_schedules for select to authenticated
  using (customer_id in (select public.my_customer_ids())
         or customer_id in (select id from public.customers where supplier_id = public.my_supplier_id()));

-- Customer sets / changes / switches off their schedule (weekdays: 0 = Sunday … 6 = Saturday).
create or replace function public.set_refill_schedule(p_customer_id uuid, p_weekdays smallint[], p_quantity integer,
                                                      p_active boolean default true, p_skip_until date default null)
returns public.refill_schedules
language plpgsql security definer set search_path = public as $$
declare
  c public.customers := public.customer_for_actor(p_customer_id, false);
  r public.refill_schedules;
begin
  if p_weekdays is null or cardinality(p_weekdays) = 0 then
    raise exception 'Choose at least one day' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000 then
    raise exception 'Choose between 1 and 1000 cans' using errcode = '22023';
  end if;
  insert into public.refill_schedules (customer_id, weekdays, quantity, active, skip_until, updated_by, updated_at)
  values (c.id, (select array_agg(distinct d order by d) from unnest(p_weekdays) d), p_quantity,
          coalesce(p_active, true), p_skip_until, auth.uid(), now())
  on conflict (customer_id) do update set weekdays = excluded.weekdays, quantity = excluded.quantity,
    active = excluded.active, skip_until = excluded.skip_until, updated_by = auth.uid(), updated_at = now()
  returning * into r;
  perform public.write_audit('refill.schedule', 'customer', c.id, c.supplier_id,
    jsonb_build_object('weekdays', r.weekdays, 'quantity', r.quantity, 'active', r.active));
  return r;
end $$;

-- Daily 6 AM India time: place today's scheduled refill orders.
create or replace function public.run_refill_schedules(p_today date default null) returns integer
language plpgsql security definer set search_path = public as $$
declare
  s record;
  o public.orders;
  v_today date := coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date);
  v_dow smallint := extract(dow from coalesce(p_today, (now() at time zone 'Asia/Kolkata')::date));
  v_owner uuid;
  n integer := 0;
begin
  for s in
    select r.*, c.supplier_id, c.customer_name, c.delivery_instructions
    from public.refill_schedules r join public.customers c on c.id = r.customer_id
    join public.suppliers sp on sp.id = c.supplier_id
    where r.active and v_dow = any (r.weekdays) and (r.skip_until is null or r.skip_until <= v_today)  -- skip_until = first day it runs again
      and (r.last_run_date is null or r.last_run_date < v_today)
      and c.status = 'active' and c.blocked_at is null and sp.status = 'active'
  loop
    update public.refill_schedules set last_run_date = v_today where customer_id = s.customer_id;
    -- Already waiting for water, or on payment hold → skip today.
    if exists (select 1 from public.orders where customer_id = s.customer_id
               and status in ('pending', 'accepted', 'preparing', 'out_for_delivery'))
       or (select payment_hold_at from public.customers where id = public.head_customer_id(s.customer_id)) is not null then
      continue;
    end if;
    insert into public.orders (supplier_id, customer_id, quantity, requested_delivery_date, delivery_instructions, created_by)
    values (s.supplier_id, s.customer_id, s.quantity, v_today, s.delivery_instructions, null)
    returning * into o;
    insert into public.order_status_history (order_id, from_status, to_status, changed_by, reason)
    values (o.id, null, 'pending', null, 'Automatic refill');
    select owner_id into v_owner from public.suppliers where id = s.supplier_id;
    perform public.notify(v_owner, 'new_order', 'info', format('Auto refill: %s cans', o.quantity),
      format('%s''s weekly refill: %s cans for today.', s.customer_name, o.quantity),
      '/supplier/orders', jsonb_build_object('order_id', o.id));
    perform public.notify_customer(s.customer_id, 'all', 'auto_refill', 'info', 'Refill ordered for you',
      format('Your automatic refill of %s cans was ordered for today.', o.quantity),
      '/app/orders', jsonb_build_object('order_id', o.id), 'refill:' || o.id);
    perform public.refresh_prediction(s.customer_id);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 2. Complaints and delivery ratings
-- ---------------------------------------------------------------------
create table public.customer_feedback (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  customer_id uuid not null references public.customers (id) on delete cascade,
  delivery_id uuid references public.deliveries (id) on delete set null,
  kind text not null check (kind in ('rating', 'complaint')),
  rating smallint check (rating between 1 and 5),
  category text check (category in ('leak', 'late', 'dirty', 'short', 'behaviour', 'taste', 'other')),
  message text check (message is null or char_length(message) <= 1000),
  status text not null default 'open' check (status in ('open', 'resolved')),
  supplier_reply text check (supplier_reply is null or char_length(supplier_reply) <= 1000),
  replied_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  constraint feedback_shape_ck check (
    (kind = 'rating' and rating is not null) or (kind = 'complaint' and category is not null))
);
create index customer_feedback_supplier_idx on public.customer_feedback (supplier_id, created_at desc);
create unique index customer_feedback_one_rating_per_delivery on public.customer_feedback (delivery_id) where kind = 'rating';
alter table public.customer_feedback enable row level security;
create policy customer_feedback_read on public.customer_feedback for select to authenticated
  using (customer_id in (select public.my_customer_ids()) or supplier_id = public.my_supplier_id() or public.is_admin());

create or replace function public.submit_feedback(p_customer_id uuid, p_kind text, p_rating integer default null,
                                                 p_category text default null, p_message text default null,
                                                 p_delivery_id uuid default null)
returns public.customer_feedback
language plpgsql security definer set search_path = public as $$
declare
  c public.customers := public.customer_for_actor(p_customer_id, false);
  f public.customer_feedback;
  v_owner uuid;
begin
  if p_delivery_id is not null and not exists (select 1 from public.deliveries where id = p_delivery_id and customer_id = c.id) then
    raise exception 'Delivery not found' using errcode = 'P0002';
  end if;
  insert into public.customer_feedback (supplier_id, customer_id, delivery_id, kind, rating, category, message, created_by,
                                        status)
  values (c.supplier_id, c.id, p_delivery_id, p_kind, p_rating, p_category, nullif(trim(coalesce(p_message, '')), ''), auth.uid(),
          case when p_kind = 'rating' then 'resolved' else 'open' end)
  on conflict (delivery_id) where kind = 'rating' do update set rating = excluded.rating, message = excluded.message
  returning * into f;
  select owner_id into v_owner from public.suppliers where id = c.supplier_id;
  if p_kind = 'complaint' or coalesce(p_rating, 5) <= 2 then
    perform public.notify(v_owner, 'feedback', 'warning',
      case when p_kind = 'complaint' then format('Complaint from %s', c.customer_name) else format('%s rated %s★', c.customer_name, p_rating) end,
      coalesce(f.message, initcap(coalesce(p_category, 'low rating'))), '/supplier/feedback', jsonb_build_object('feedback_id', f.id));
  end if;
  return f;
end $$;

create or replace function public.reply_feedback(p_feedback_id uuid, p_reply text, p_resolve boolean default true)
returns public.customer_feedback
language plpgsql security definer set search_path = public as $$
declare
  f public.customer_feedback;
begin
  select * into f from public.customer_feedback where id = p_feedback_id;
  if f.id is null or f.supplier_id is distinct from public.my_supplier_id() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.customer_feedback set supplier_reply = nullif(trim(coalesce(p_reply, '')), ''), replied_at = now(),
    status = case when p_resolve then 'resolved' else status end
  where id = f.id returning * into f;
  if f.supplier_reply is not null then
    perform public.notify_customer(f.customer_id, 'all', 'feedback', 'info', 'Your supplier replied',
      f.supplier_reply, '/app/help', jsonb_build_object('feedback_id', f.id));
  end if;
  return f;
end $$;

-- Average rating (last 90 days) shown to customers and suppliers.
create or replace function public.supplier_rating(p_supplier_id uuid)
returns table (average numeric, ratings integer, open_complaints integer)
language sql stable security definer set search_path = public as $$
  select round(avg(rating) filter (where kind = 'rating' and created_at > now() - interval '90 days'), 1),
         (count(*) filter (where kind = 'rating' and created_at > now() - interval '90 days'))::int,
         (count(*) filter (where kind = 'complaint' and status = 'open'))::int
  from public.customer_feedback where supplier_id = p_supplier_id;
$$;

-- ---------------------------------------------------------------------
-- 3. Water quality information
-- ---------------------------------------------------------------------
alter table public.supplier_settings add column water_quality jsonb not null default '{}'::jsonb;

create or replace function public.set_water_quality(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_owner();
  q jsonb;
begin
  q := jsonb_strip_nulls(jsonb_build_object(
    'tds_ppm', case when (p ->> 'tds_ppm') ~ '^\d{1,4}$' then (p ->> 'tds_ppm')::int end,
    'tested_on', case when (p ->> 'tested_on') ~ '^\d{4}-\d{2}-\d{2}$' then p ->> 'tested_on' end,
    'bis_license', nullif(left(trim(coalesce(p ->> 'bis_license', '')), 60), ''),
    'fssai_license', nullif(left(trim(coalesce(p ->> 'fssai_license', '')), 60), ''),
    'source', nullif(left(trim(coalesce(p ->> 'source', '')), 200), ''),
    'process', nullif(left(trim(coalesce(p ->> 'process', '')), 300), ''),
    'report_url', case when (p ->> 'report_url') ~ '^https://' then left(p ->> 'report_url', 500) end));
  update public.supplier_settings set water_quality = q where supplier_id = v_sid;
  return q;
end $$;

-- What a customer sees about their supplier's water.
create or replace function public.my_supplier_quality(p_customer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.customers := public.customer_for_actor(p_customer_id, true);
begin
  return (select jsonb_build_object('business_name', s.business_name, 'quality', st.water_quality,
                                    'rating', (select to_jsonb(r) from public.supplier_rating(s.id) r))
          from public.suppliers s join public.supplier_settings st on st.supplier_id = s.id where s.id = c.supplier_id);
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.set_refill_schedule(uuid, smallint[], integer, boolean, date)',
                           'public.submit_feedback(uuid, text, integer, text, text, uuid)',
                           'public.reply_feedback(uuid, text, boolean)', 'public.supplier_rating(uuid)',
                           'public.set_water_quality(jsonb)', 'public.my_supplier_quality(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  execute 'revoke execute on function public.run_refill_schedules(date) from public, anon, authenticated';
  execute 'grant execute on function public.run_refill_schedules(date) to service_role';
end $$;

-- Daily 06:00 India time (00:30 UTC).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('wd-refill-schedules', '30 0 * * *', $c$ select public.run_refill_schedules(); $c$);
  end if;
end $$;
