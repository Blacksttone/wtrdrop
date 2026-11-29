-- =====================================================================
-- Waterdrop — account deletion (Play Store requirement) and the business
-- details shown on the public policy pages.
-- =====================================================================

-- Removes a person's personal data. Called only by the delete-account Edge Function
-- (service role) after it has checked who the caller is; the login is then removed.
-- Delivery and bill records stay with the supplier (accounting) without the person's details.
create or replace function public.anonymize_account(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid;
  n_customers integer;
begin
  if not public.is_trusted_backend() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select id into v_sid from public.suppliers where owner_id = p_user_id;
  if v_sid is not null then
    update public.suppliers set status = 'suspended', listed = false, email = null where id = v_sid;
    perform public.write_audit('supplier.owner_deleted_account', 'supplier', v_sid, v_sid, '{}'::jsonb);
  end if;
  delete from public.supplier_staff where user_id = p_user_id;
  delete from public.customer_account_members where user_id = p_user_id;
  update public.customers set user_id = null where user_id = p_user_id;
  get diagnostics n_customers = row_count;
  delete from public.push_tokens where user_id = p_user_id;
  delete from public.staff_locations where user_id = p_user_id;
  update public.profiles set full_name = 'Deleted user', phone = null, email = null, is_disabled = true,
    notification_preferences = '{"email": false, "whatsapp": false, "noncritical": false}'::jsonb
  where id = p_user_id;
  perform public.write_audit('account.deleted', 'profile', p_user_id, v_sid, jsonb_build_object('customer_links_removed', n_customers));
  return jsonb_build_object('supplier_suspended', v_sid is not null, 'customer_links_removed', n_customers);
end $$;
revoke execute on function public.anonymize_account(uuid) from public, anon, authenticated;
grant execute on function public.anonymize_account(uuid) to service_role;

-- Business details for Privacy / Terms / Refund / Contact pages (edited by the admin).
alter table public.platform_pricing add column business_info jsonb not null default '{}'::jsonb;

create or replace function public.admin_update_business_info(p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q jsonb;
begin
  perform public.require_admin();
  q := jsonb_strip_nulls(jsonb_build_object(
    'legal_name', nullif(left(trim(coalesce(p ->> 'legal_name', '')), 120), ''),
    'brand', nullif(left(trim(coalesce(p ->> 'brand', '')), 60), ''),
    'address', nullif(left(trim(coalesce(p ->> 'address', '')), 400), ''),
    'phone', nullif(left(trim(coalesce(p ->> 'phone', '')), 20), ''),
    'email', nullif(left(trim(coalesce(p ->> 'email', '')), 120), ''),
    'grievance_officer', nullif(left(trim(coalesce(p ->> 'grievance_officer', '')), 120), ''),
    'gstin', nullif(left(trim(coalesce(p ->> 'gstin', '')), 20), ''),
    'city', nullif(left(trim(coalesce(p ->> 'city', '')), 60), '')));
  update public.platform_pricing set business_info = q, updated_at = now(), updated_by = auth.uid() where id;
  return q;
end $$;

-- Public (no login): what the policy and pricing pages show.
create or replace function public.public_business_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('business', business_info,
    'pricing', jsonb_build_object('home', home_fee, 'store_branch', store_branch_fee, 'company_single', company_single_fee,
                                  'company_head', company_head_fee, 'company_extra_branch', company_extra_branch_fee,
                                  'supplier', supplier_fee, 'coworker', coworker_fee),
    'updated_at', updated_at)
  from public.platform_pricing where id;
$$;

revoke execute on function public.admin_update_business_info(jsonb) from public, anon;
grant execute on function public.admin_update_business_info(jsonb) to authenticated, service_role;
revoke execute on function public.public_business_info() from public;
grant execute on function public.public_business_info() to anon, authenticated, service_role;
