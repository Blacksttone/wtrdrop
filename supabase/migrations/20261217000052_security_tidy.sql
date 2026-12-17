-- Security tidy-up (advisor warnings):
-- 1. Trigger functions are never meant to be called through the API. Postgres only
--    checks EXECUTE when a trigger is created, so revoking it does not stop the triggers.
revoke execute on function public.tg_auto_order_low_stock() from public, anon, authenticated;
revoke execute on function public.tg_guard_supplier_vendor() from public, anon, authenticated;
revoke execute on function public.tg_order_notify_account_admins() from public, anon, authenticated;
revoke execute on function public.tg_order_set_orderer() from public, anon, authenticated;

-- 2. Fixed search_path for the India-date helper.
alter function public.supplier_local_date() set search_path = pg_catalog, public;
