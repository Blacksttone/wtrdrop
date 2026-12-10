-- Phones that can show the full-screen "Confirm delivery" pop-up (app 1.0.67+).
-- Older app versions keep getting the normal notification.
alter table public.push_tokens add column if not exists popup boolean not null default false;

drop function if exists public.register_push_token(text, text);
create or replace function public.register_push_token(p_token text, p_platform text default 'android', p_popup boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare v_uid uuid := public.require_auth();
begin
  if p_token is null or char_length(p_token) not between 20 and 4096 then
    raise exception 'Invalid push token' using errcode = '22023';
  end if;
  insert into public.push_tokens (user_id, token, platform, popup) values (v_uid, p_token, coalesce(p_platform, 'android'), coalesce(p_popup, false))
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, popup = excluded.popup, last_seen_at = now();
  delete from public.push_tokens where user_id = v_uid and id not in (
    select id from public.push_tokens where user_id = v_uid order by last_seen_at desc limit 5);
end $$;
revoke all on function public.register_push_token(text, text, boolean) from public, anon;
grant execute on function public.register_push_token(text, text, boolean) to authenticated;
