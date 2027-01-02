-- Non-admins cannot read a supplier's bank details.
do $$
declare ok boolean := false;
begin
  begin
    perform public.admin_supplier_details(gen_random_uuid());
  exception when insufficient_privilege then ok := true;
  end;
  if not ok then raise exception 'admin_supplier_details must refuse non-admins'; end if;
end $$;
