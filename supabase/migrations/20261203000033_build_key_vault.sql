-- =====================================================================
-- Waterdrop — let the release build scripts keep the Android signing key in
-- the Vault without the key ever being typed into SQL by hand.
-- Only the service role can call these, and only for wd_android_* secrets.
-- =====================================================================
create or replace function public.service_vault_put(p_name text, p_value text, p_description text default null) returns boolean
language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  if p_name !~ '^wd_android_[a-z_]+$' then
    raise exception 'Only wd_android_* secrets' using errcode = '42501';
  end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then
    perform vault.create_secret(p_value, p_name, p_description);
  else
    perform vault.update_secret(v_id, p_value, p_name, coalesce(p_description, (select description from vault.secrets where id = v_id)));
  end if;
  return true;
end $$;

create or replace function public.service_vault_get(p_name text) returns text
language plpgsql stable security definer set search_path = public, vault as $$
begin
  if p_name !~ '^wd_android_[a-z_]+$' then
    raise exception 'Only wd_android_* secrets' using errcode = '42501';
  end if;
  return (select decrypted_secret from vault.decrypted_secrets where name = p_name);
end $$;

revoke execute on function public.service_vault_put(text, text, text) from public, anon, authenticated;
revoke execute on function public.service_vault_get(text) from public, anon, authenticated;
grant execute on function public.service_vault_put(text, text, text) to service_role;
grant execute on function public.service_vault_get(text) to service_role;
