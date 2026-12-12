-- Public, non-secret app settings the app reads at runtime (no app update needed to change them).
-- google_web_client_id: the Google OAuth "Web" client ID used for the native account picker.
create table if not exists public.app_public_config (
  key text primary key check (key ~ '^[a-z0-9_]{1,64}$'),
  value text not null check (char_length(value) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.app_public_config enable row level security;
drop policy if exists app_public_config_read on public.app_public_config;
create policy app_public_config_read on public.app_public_config for select to anon, authenticated using (true);
revoke insert, update, delete on public.app_public_config from anon, authenticated;
grant select on public.app_public_config to anon, authenticated;

-- Admins change a value from SQL or the admin tools.
create or replace function public.admin_set_public_config(p_key text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  if p_value is null or btrim(p_value) = '' then
    delete from public.app_public_config where key = p_key;
  else
    insert into public.app_public_config (key, value) values (p_key, btrim(p_value))
    on conflict (key) do update set value = excluded.value, updated_at = now();
  end if;
end $$;
revoke execute on function public.admin_set_public_config(text, text) from public, anon;
grant execute on function public.admin_set_public_config(text, text) to authenticated;
