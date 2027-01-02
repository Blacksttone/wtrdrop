-- Waterdrop admin: a supplier's business, payment and bank details (for verification and support).
create or replace function public.admin_supplier_details(p_supplier_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  r jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select jsonb_build_object(
           'address', s.address, 'delivery_area', s.delivery_area, 'email', s.email, 'phone', s.phone,
           'billing_info', coalesce(s.billing_info, '{}'::jsonb),
           'can_price', st.default_can_price, 'billing_day', st.billing_day, 'invoice_prefix', st.invoice_prefix,
           'owner_email', (select u.email from auth.users u where u.id = s.owner_id))
    into r
    from public.suppliers s left join public.supplier_settings st on st.supplier_id = s.id
   where s.id = p_supplier_id;
  return r;
end $$;
revoke all on function public.admin_supplier_details(uuid) from public, anon;
grant execute on function public.admin_supplier_details(uuid) to authenticated;
