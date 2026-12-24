-- Every customer gets a serial number within their supplier (1, 2, 3 … in the order they joined).
-- It never changes, shows in the app and is printed on the customer's QR sticker, so stickers are easy to sort and match.

alter table public.customers add column if not exists customer_no integer;

update public.customers c set customer_no = x.n
  from (select id, row_number() over (partition by supplier_id order by created_at, id) as n from public.customers) x
 where x.id = c.id and c.customer_no is null;

create unique index if not exists customers_supplier_no_uq on public.customers (supplier_id, customer_no);

create or replace function public.tg_customer_no() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.customer_no is null then
    perform pg_advisory_xact_lock(hashtext('customer_no:' || new.supplier_id::text));  -- two joins at once get different numbers
    select coalesce(max(customer_no), 0) + 1 into new.customer_no from public.customers where supplier_id = new.supplier_id;
  end if;
  return new;
end $$;
revoke execute on function public.tg_customer_no() from public, anon, authenticated;
drop trigger if exists customers_customer_no on public.customers;
create trigger customers_customer_no before insert on public.customers
  for each row execute function public.tg_customer_no();

-- A customer's number cannot be changed by hand.
create or replace function public.tg_customer_no_fixed() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.customer_no is not null and new.customer_no is distinct from old.customer_no then
    new.customer_no := old.customer_no;
  end if;
  return new;
end $$;
drop trigger if exists customers_customer_no_fixed on public.customers;
create trigger customers_customer_no_fixed before update on public.customers
  for each row execute function public.tg_customer_no_fixed();

drop function public.list_supplier_customers();
create or replace function public.list_supplier_customers()
returns table (
  id uuid, customer_name text, phone text, address text, status public.customer_status, has_app boolean,
  current_stock integer, stock_confirmed boolean, level text, predicted_empty_date date,
  daily_consumption integer, can_price numeric, balance numeric, created_at timestamptz,
  household_type text, members_count integer, blocked boolean,
  account_name text, account_type text, branch_name text, bill_to_customer_id uuid, cans_out integer,
  latitude double precision, longitude double precision, last_stock_check_at timestamptz,
  weekly_required_cans integer, payment_hold boolean, avatar_url text, customer_no integer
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
         (select pr.avatar_url from public.profiles pr where pr.id = c.user_id), c.customer_no
  from public.customers c left join public.customer_stock s on s.customer_id = c.id
  left join public.customer_accounts a on a.id = c.account_id
  where c.supplier_id = public.my_supplier_id()
  order by c.customer_no nulls last, c.customer_name;
$$;
revoke execute on function public.list_supplier_customers() from public, anon;
grant execute on function public.list_supplier_customers() to authenticated, service_role;

create or replace function public.admin_supplier_customers_qr(p_supplier_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x order by (x ->> 'customer_no')::int nulls last, x ->> 'customer_name') from (
      select jsonb_build_object(
        'id', c.id, 'customer_no', c.customer_no, 'customer_name', c.customer_name, 'branch_name', c.branch_name, 'phone', c.phone, 'address', c.address,
        'account_name', a.name, 'account_type', a.account_type, 'created_at', c.created_at,
        'status', c.status, 'blocked', c.blocked_at is not null, 'has_app', (c.user_id is not null or c.account_id is not null),
        'qr_scanned_at', c.qr_verified_at,
        'qr_order_id', q.id, 'qr_order_status', q.status, 'qr_order_at', q.created_at, 'qr_delivered_at', q.delivered_at, 'qr_due_on', q.due_on,
        'has_qr', (c.qr_verified_at is not null or exists (select 1 from public.qr_sticker_orders d where d.customer_id = c.id and d.status = 'delivered'))
      ) as x
      from public.customers c
      left join public.customer_accounts a on a.id = c.account_id
      left join lateral (select * from public.qr_sticker_orders q where q.customer_id = c.id and q.kind = 'customer' order by q.created_at desc limit 1) q on true
      where c.supplier_id = p_supplier_id
    ) s), '[]'::jsonb);
end $$;
