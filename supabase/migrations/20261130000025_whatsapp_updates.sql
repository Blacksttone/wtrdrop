-- =====================================================================
-- Waterdrop — WhatsApp updates: on by default for people with a phone
-- number; only important updates (bills, reminders, orders, deliveries,
-- critical stock). Sent with an approved Meta template by the dispatcher.
-- =====================================================================

create or replace function public.notify(
  p_user_id uuid,
  p_type text,
  p_severity text,
  p_title text,
  p_message text,
  p_link text default null,
  p_data jsonb default '{}'::jsonb,
  p_dedupe_key text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_prefs jsonb;
  v_email text;
  v_phone text;
  v_disabled boolean;
  v_id uuid;
  v_noncritical_ok boolean;
begin
  if p_user_id is null then
    return null;
  end if;
  select notification_preferences, email, phone, is_disabled
    into v_prefs, v_email, v_phone, v_disabled
  from public.profiles where id = p_user_id;
  if not found or v_disabled then
    return null;
  end if;

  v_noncritical_ok := coalesce((v_prefs ->> 'noncritical')::boolean, true);
  -- Customers may silence non-critical alerts; critical ones always land in-app.
  if p_type in ('low_stock', 'order_recommended', 'payment_due') and not v_noncritical_ok then
    return null;
  end if;

  insert into public.notifications (
    user_id, notification_type, severity, title, message, link, data, dedupe_key, email_status, whatsapp_status
  ) values (
    p_user_id, p_type, coalesce(p_severity, 'info'), left(p_title, 160), left(p_message, 1000), p_link,
    coalesce(p_data, '{}'::jsonb), p_dedupe_key,
    case when v_email is not null and coalesce((v_prefs ->> 'email')::boolean, true) then 'pending' else 'skipped' end,
    -- WhatsApp: important updates only (each message costs money), unless the person switched it off.
    case when v_phone is not null and coalesce((v_prefs ->> 'whatsapp')::boolean, true)
              and p_type in ('bill_generated', 'payment_due', 'payment_overdue', 'payment_received', 'order_accepted',
                             'order_status', 'delivery_scheduled', 'delivery_confirmation_required', 'critical_stock',
                             'auto_refill', 'account', 'new_order')
         then 'pending' else 'skipped' end
  )
  on conflict (dedupe_key) do nothing
  returning id into v_id;
  return v_id;
end $$;

alter table public.profiles alter column notification_preferences
  set default '{"email": true, "whatsapp": true, "noncritical": true}'::jsonb;
-- Before launch: switch the old "off" default on for everyone.
update public.profiles set notification_preferences = jsonb_set(notification_preferences, '{whatsapp}', 'true'::jsonb)
 where coalesce((notification_preferences ->> 'whatsapp')::boolean, false) = false;

revoke execute on function public.notify(uuid, text, text, text, text, text, jsonb, text) from public, anon, authenticated;
