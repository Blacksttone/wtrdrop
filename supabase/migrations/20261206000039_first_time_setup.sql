-- =====================================================================
-- Waterdrop — first-time setup for people who sign in with Google.
-- Google gives a name and email but no mobile number or role, so the app
-- asks once: "I need water" / "I supply water" + mobile number.
-- The role can be picked only while the person has nothing set up yet.
-- =====================================================================

-- Let the setup function (and only it) change the role, via a transaction-local flag.
create or replace function public.tg_guard_profile_update() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_trusted_backend() or public.is_admin()
     or current_setting('waterdrop.first_time_setup', true) = 'on' then
    return new;
  end if;
  if new.role is distinct from old.role or new.is_disabled is distinct from old.is_disabled then
    raise exception 'Not allowed to change role or account status' using errcode = '42501';
  end if;
  if new.id is distinct from old.id then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.complete_first_time_setup(p_role public.app_role, p_full_name text, p_phone text)
returns public.profiles
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  p public.profiles;
begin
  if v_uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_role not in ('customer', 'supplier') then
    raise exception 'Choose customer or supplier' using errcode = '22023';
  end if;
  if coalesce(trim(p_phone), '') !~ '^\+?[0-9 ]{7,16}$' then
    raise exception 'Enter a valid mobile number' using errcode = '22023';
  end if;
  if char_length(coalesce(trim(p_full_name), '')) not between 1 and 120 then
    raise exception 'Enter your name' using errcode = '22023';
  end if;
  select * into p from public.profiles where id = v_uid;
  if p.role = 'admin' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- Role can only be chosen before anything is set up.
  if p.role is distinct from p_role and (
       exists (select 1 from public.suppliers where owner_id = v_uid)
    or exists (select 1 from public.supplier_staff where user_id = v_uid)
    or exists (select 1 from public.customer_accounts where owner_id = v_uid)
    or exists (select 1 from public.customer_account_members where user_id = v_uid)
    or exists (select 1 from public.customers where user_id = v_uid)) then
    raise exception 'Your account is already set up' using errcode = '42501';
  end if;
  perform set_config('waterdrop.first_time_setup', 'on', true);
  update public.profiles set role = p_role, full_name = trim(p_full_name), phone = trim(p_phone)
  where id = v_uid returning * into p;
  perform set_config('waterdrop.first_time_setup', 'off', true);
  return p;
end $$;

revoke execute on function public.complete_first_time_setup(public.app_role, text, text) from public, anon;
grant execute on function public.complete_first_time_setup(public.app_role, text, text) to authenticated;
