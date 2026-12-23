-- A delivery the customer never confirms is confirmed automatically 3 days after the supplier recorded it,
-- with the supplier's count, so it goes on the bill. The customer and the supplier are told; a wrong count
-- can still be fixed with a delivery adjustment. Very large deliveries (500+ cans, usually a typo or a test)
-- are never confirmed automatically: a person must confirm them.

alter table public.deliveries add column if not exists auto_confirmed_at timestamptz;

create or replace function public.auto_confirm_old_deliveries(p_now timestamptz default now(), p_days integer default 3)
returns integer
language plpgsql security definer set search_path = public as $$
declare
  d record;
  n integer := 0;
  v_owner uuid;
begin
  for d in
    select dl.id, dl.customer_id, dl.supplier_id, dl.actual_quantity, dl.delivery_date, c.customer_name
      from public.deliveries dl
      join public.customers c on c.id = dl.customer_id
     where dl.status = 'awaiting_confirmation'
       and dl.created_at < p_now - make_interval(days => p_days)
       and dl.actual_quantity < 500
     order by dl.created_at
     limit 500
  loop
    begin
      perform public.apply_delivery_confirmation(d.id, d.actual_quantity,
        format('Confirmed automatically: no reply in %s days', p_days), true);
      update public.deliveries set auto_confirmed_at = p_now where id = d.id;
      perform public.notify_customer(d.customer_id, 'all', 'delivery_confirmed', 'info',
        'Delivery confirmed automatically',
        format('%s can%s delivered on %s were confirmed automatically after %s days. If the count is wrong, tell your supplier.',
               d.actual_quantity, case when d.actual_quantity = 1 then '' else 's' end, to_char(d.delivery_date, 'DD Mon'), p_days),
        '/app/deliveries', jsonb_build_object('delivery_id', d.id, 'auto', true), 'auto_confirmed:' || d.id);
      select owner_id into v_owner from public.suppliers where id = d.supplier_id;
      perform public.notify(v_owner, 'delivery_confirmed', 'info',
        format('Auto-confirmed: %s', d.customer_name),
        format('%s did not confirm in %s days, so %s can%s (%s) were confirmed with your count. They go on the bill.',
               d.customer_name, p_days, d.actual_quantity, case when d.actual_quantity = 1 then '' else 's' end, to_char(d.delivery_date, 'DD Mon')),
        '/supplier/deliveries', jsonb_build_object('delivery_id', d.id, 'auto', true), 'auto_confirmed_sup:' || d.id);
      n := n + 1;
    exception when others then
      raise warning 'auto-confirm % failed: %', d.id, sqlerrm;  -- one bad row must not stop the rest
    end;
  end loop;
  return n;
end $$;
revoke execute on function public.auto_confirm_old_deliveries(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.auto_confirm_old_deliveries(timestamptz, integer) to service_role;

create or replace function public.remind_unconfirmed_deliveries(p_now timestamptz default now())
returns integer
language plpgsql security definer set search_path = public as $$
declare
  d record;
  n integer := 0;
  v_hour integer := extract(hour from (p_now at time zone 'Asia/Kolkata'))::int;
begin
  if v_hour < 7 or v_hour >= 21 then
    return 0;  -- no reminders at night
  end if;
  for d in
    select dl.id, dl.customer_id, dl.actual_quantity, dl.delivery_date, coalesce(r.sent, 0) as sent
      from public.deliveries dl
      join public.customers c on c.id = dl.customer_id
      left join public.delivery_confirm_reminders r on r.delivery_id = dl.id
     where dl.status = 'awaiting_confirmation'
       and dl.created_at < p_now - interval '2 hours'
       and dl.created_at > p_now - interval '7 days'
       and c.status = 'active' and c.blocked_at is null
       and (c.user_id is not null or c.account_id is not null)          -- customers who use the app
       and coalesce(r.sent, 0) < 6
       and (r.delivery_id is null or r.last_sent_at < p_now - interval '4 hours')
     order by dl.created_at
     limit 500
  loop
    perform public.notify_customer(d.customer_id, 'all', 'delivery_confirmation_required', 'warning',
      'Please confirm your water delivery',
      format('Reminder: %s can%s delivered on %s are waiting for your confirmation. If you do not reply, it is confirmed automatically 3 days after delivery.',
             d.actual_quantity, case when d.actual_quantity = 1 then '' else 's' end, to_char(d.delivery_date, 'DD Mon')),
      '/app/deliveries?confirm=1', jsonb_build_object('delivery_id', d.id, 'reminder', d.sent + 1),
      'confirm_remind:' || d.id || ':' || (d.sent + 1));
    insert into public.delivery_confirm_reminders (delivery_id, sent, last_sent_at) values (d.id, 1, p_now)
      on conflict (delivery_id) do update set sent = public.delivery_confirm_reminders.sent + 1, last_sent_at = p_now;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Every hour.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('wd-auto-confirm', '7 * * * *', $c$ select public.auto_confirm_old_deliveries(); $c$);
  end if;
end $$;
