-- Deliveries the customer has not confirmed are not billed. Remind them:
-- first 2 hours after the supplier recorded the delivery, then every 4 hours,
-- only between 7 AM and 9 PM India time, at most 6 reminders (about 2 days).
-- The reminder is the same "Please confirm your water delivery" alert, so the phone shows the pop-up.

create table public.delivery_confirm_reminders (
  delivery_id uuid primary key references public.deliveries (id) on delete cascade,
  sent integer not null default 0,
  last_sent_at timestamptz not null default now()
);
alter table public.delivery_confirm_reminders enable row level security;  -- server only, no policies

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
      format('Reminder: %s can%s delivered on %s are waiting for your confirmation. Only confirmed cans go on your bill.',
             d.actual_quantity, case when d.actual_quantity = 1 then '' else 's' end, to_char(d.delivery_date, 'DD Mon')),
      '/app/deliveries?confirm=1', jsonb_build_object('delivery_id', d.id, 'reminder', d.sent + 1),
      'confirm_remind:' || d.id || ':' || (d.sent + 1));
    insert into public.delivery_confirm_reminders (delivery_id, sent, last_sent_at) values (d.id, 1, p_now)
      on conflict (delivery_id) do update set sent = public.delivery_confirm_reminders.sent + 1, last_sent_at = p_now;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.remind_unconfirmed_deliveries(timestamptz) from public, anon, authenticated;
grant execute on function public.remind_unconfirmed_deliveries(timestamptz) to service_role;

-- Every 15 minutes.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('wd-confirm-reminders', '*/15 * * * *', $c$ select public.remind_unconfirmed_deliveries(); $c$);
  end if;
end $$;
