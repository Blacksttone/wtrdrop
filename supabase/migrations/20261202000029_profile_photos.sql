-- =====================================================================
-- Waterdrop — profile photos for everyone (customers, suppliers, co-workers).
-- Photos live in the public "avatars" bucket under <auth.uid()>/…; the
-- supplier's customer list shows each customer's photo.
-- =====================================================================

alter table public.profiles add column avatar_url text
  check (avatar_url is null or (char_length(avatar_url) <= 500 and avatar_url ~ '^https?://'));

do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present; skipping bucket setup';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/webp'])
  on conflict (id) do nothing;
  execute $p$ create policy "avatars are publicly readable" on storage.objects for select
    using (bucket_id = 'avatars') $p$;
  execute $p$ create policy "users upload their own avatar" on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
  execute $p$ create policy "users update their own avatar" on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
  execute $p$ create policy "users delete their own avatar" on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text) $p$;
end $$;

drop function public.list_supplier_customers();
create or replace function public.list_supplier_customers()
returns table (
  id uuid, customer_name text, phone text, address text, status public.customer_status, has_app boolean,
  current_stock integer, stock_confirmed boolean, level text, predicted_empty_date date,
  daily_consumption integer, can_price numeric, balance numeric, created_at timestamptz,
  household_type text, members_count integer, blocked boolean,
  account_name text, account_type text, branch_name text, bill_to_customer_id uuid, cans_out integer,
  latitude double precision, longitude double precision, last_stock_check_at timestamptz,
  weekly_required_cans integer, payment_hold boolean, avatar_url text
)
language sql stable security definer set search_path = public as $$
  select c.id, c.customer_name, c.phone, c.address, c.status, c.user_id is not null,
         coalesce(s.current_stock, 0), coalesce(s.has_opening_stock, false),
         case when not coalesce(s.has_opening_stock, false) then 'unknown'
              else case public.stock_level_for(s.current_stock, c.low_stock_threshold, c.critical_threshold)
                     when 'critical' then 'critical' when 'low' then 'low' else 'ok' end end,
         s.predicted_empty_date, c.daily_consumption, public.effective_can_price(c.id),
         case when c.bill_to_customer_id is null then public.customer_balance(c.id) end, c.created_at,
         c.household_type, c.members_count, c.blocked_at is not null,
         a.name, a.account_type::text, c.branch_name, c.bill_to_customer_id, public.cans_out(c.id),
         c.latitude, c.longitude, c.last_stock_check_at, c.weekly_required_cans, c.payment_hold_at is not null,
         (select pr.avatar_url from public.profiles pr where pr.id = c.user_id)
  from public.customers c left join public.customer_stock s on s.customer_id = c.id
  left join public.customer_accounts a on a.id = c.account_id
  where c.supplier_id = public.my_supplier_id()
  order by c.customer_name;
$$;

revoke execute on function public.list_supplier_customers() from public, anon;
grant execute on function public.list_supplier_customers() to authenticated, service_role;
