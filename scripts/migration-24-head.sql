-- ---------------------------------------------------------------------
-- 1. Products: 20L can (existing) + 1L / 500ml bottle cases (add-ons)
-- ---------------------------------------------------------------------
create table public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  code text not null check (code in ('case_1l', 'case_500ml')),
  name text not null check (char_length(name) between 1 and 60),
  bottles_per_case integer not null check (bottles_per_case between 1 and 200),
  price numeric(12,2) not null check (price >= 0 and price <= 100000),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (supplier_id, code)
);
alter table public.supplier_products enable row level security;
create policy supplier_products_read on public.supplier_products for select to authenticated
  using (supplier_id = public.my_supplier_id()
         or supplier_id in (select supplier_id from public.customers where id in (select public.my_customer_ids()))
         or public.is_admin());

create or replace function public.upsert_product(p_code text, p_bottles_per_case integer, p_price numeric, p_active boolean default true)
returns public.supplier_products
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  p public.supplier_products;
begin
  if v_sid is null then
    raise exception 'Only the owner or a manager can change products' using errcode = '42501';
  end if;
  insert into public.supplier_products (supplier_id, code, name, bottles_per_case, price, active)
  values (v_sid, p_code, case p_code when 'case_1l' then '1 litre bottle case' else '500 ml bottle case' end,
          p_bottles_per_case, p_price, coalesce(p_active, true))
  on conflict (supplier_id, code) do update set bottles_per_case = excluded.bottles_per_case, price = excluded.price,
    active = excluded.active
  returning * into p;
  perform public.write_audit('product.saved', 'product', p.id, v_sid, to_jsonb(p));
  return p;
end $$;

-- Bottle cases asked for with an order.
create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.supplier_products (id),
  quantity integer not null check (quantity between 1 and 1000),
  unit_price numeric(12,2) not null,
  primary key (order_id, product_id)
);
alter table public.order_items enable row level security;
create policy order_items_read on public.order_items for select to authenticated
  using (order_id in (select id from public.orders where supplier_id = public.my_supplier_id()
                                                     or customer_id in (select public.my_customer_ids())));

create or replace function public.set_order_items(p_order_id uuid, p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  it record;
  n integer := 0;
begin
  select * into o from public.orders where id = p_order_id;
  if o.id is null then
    raise exception 'Order not found' using errcode = 'P0002';
  end if;
  if not (o.supplier_id = public.my_supplier_id() or o.customer_id in (select public.my_customer_ids())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if o.status not in ('pending', 'accepted', 'preparing', 'out_for_delivery') then
    raise exception 'This order is closed' using errcode = '22023';
  end if;
  delete from public.order_items where order_id = o.id;
  for it in select (e ->> 'product_id')::uuid as product_id, (e ->> 'quantity')::int as quantity
            from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) e loop
    if coalesce(it.quantity, 0) <= 0 then continue; end if;
    insert into public.order_items (order_id, product_id, quantity, unit_price)
    select o.id, p.id, least(it.quantity, 1000), p.price from public.supplier_products p
     where p.id = it.product_id and p.supplier_id = o.supplier_id and p.active;
    if not found then
      raise exception 'Product not available' using errcode = '22023';
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Bottle cases actually handed over (billed on the monthly bill).
create table public.product_sales (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  customer_id uuid not null references public.customers (id) on delete restrict,
  order_id uuid references public.orders (id) on delete set null,
  product_id uuid not null references public.supplier_products (id),
  product_name text not null,
  quantity integer not null check (quantity between 1 and 1000),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  sale_date date not null,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index product_sales_customer_idx on public.product_sales (customer_id, sale_date);
alter table public.product_sales enable row level security;
create policy product_sales_read on public.product_sales for select to authenticated
  using (supplier_id = public.my_supplier_id() or customer_id in (select public.my_customer_ids()) or public.is_admin());

create or replace function public.record_product_sale(p_customer_id uuid, p_product_id uuid, p_quantity integer,
                                                      p_order_id uuid default null, p_date date default null)
returns public.product_sales
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.my_supplier_id();
  c public.customers;
  p public.supplier_products;
  s public.product_sales;
begin
  select * into c from public.customers where id = p_customer_id;
  select * into p from public.supplier_products where id = p_product_id;
  if v_sid is null or c.supplier_id is distinct from v_sid or p.supplier_id is distinct from v_sid then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity < 1 or p_quantity > 1000 then
    raise exception 'Enter between 1 and 1000 cases' using errcode = '22023';
  end if;
  insert into public.product_sales (supplier_id, customer_id, order_id, product_id, product_name, quantity, unit_price, sale_date, created_by)
  values (v_sid, c.id, p_order_id, p.id, p.name, p_quantity, p.price,
          coalesce(p_date, public.customer_local_date(c.id)), auth.uid())
  returning * into s;
  perform public.write_audit('product.sold', 'customer', c.id, v_sid, jsonb_build_object('product', p.name, 'quantity', p_quantity));
  return s;
end $$;

alter table public.invoice_items add column product_sale_id uuid references public.product_sales (id) on delete restrict;
alter table public.invoice_items drop constraint invoice_items_source_ck;
alter table public.invoice_items add constraint invoice_items_source_ck
  check (num_nonnulls(delivery_id, delivery_adjustment_id, fee_month, product_sale_id) = 1
         and (fee_month is null) = (fee_customer_id is null));
create unique index invoice_items_product_sale_uq on public.invoice_items (product_sale_id) where product_sale_id is not null;

-- ---------------------------------------------------------------------
-- 2. Join advance: one-time, non-refundable, new customers only
-- ---------------------------------------------------------------------
alter table public.supplier_settings add column join_advance numeric(12,2) not null default 0
  check (join_advance >= 0 and join_advance <= 100000);
alter table public.customers add column advance_due numeric(12,2);
alter table public.customers add column advance_paid_at timestamptz;
alter table public.customers add column advance_paid_amount numeric(12,2);
alter table public.customers add column advance_waived boolean not null default false;

create or replace function public.advance_pending(p_customer_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(advance_due > 0 and advance_paid_at is null and not advance_waived, false)
  from public.customers where id = p_customer_id;
$$;

-- New customers (not more branches of an account that already joined) owe the supplier's join advance.
create or replace function public.customers_join_advance() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_amt numeric;
begin
  if new.advance_due is not null then
    return new;
  end if;
  if new.account_id is not null and exists (select 1 from public.customers
       where account_id = new.account_id and supplier_id = new.supplier_id) then
    return new;
  end if;
  select join_advance into v_amt from public.supplier_settings where supplier_id = new.supplier_id;
  if coalesce(v_amt, 0) > 0 then
    new.advance_due := v_amt;
  end if;
  return new;
end $$;
create trigger customers_join_advance before insert on public.customers
  for each row execute function public.customers_join_advance();

create or replace function public.set_join_advance(p_amount numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_supplier_owner();
begin
  if p_amount is null or p_amount < 0 or p_amount > 100000 then
    raise exception 'Enter an amount between 0 and 100000' using errcode = '22023';
  end if;
  update public.supplier_settings set join_advance = round(p_amount, 2) where supplier_id = v_sid;
  return round(p_amount, 2);
end $$;

-- Supplier: advance received (cash/UPI) or waived.
create or replace function public.settle_join_advance(p_customer_id uuid, p_waive boolean default false) returns public.customers
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.my_manager_supplier_id();
  c public.customers;
begin
  select * into c from public.customers where id = p_customer_id;
  if v_sid is null or c.supplier_id is distinct from v_sid then
    raise exception 'Only the owner or a manager can do this' using errcode = '42501';
  end if;
  if not public.advance_pending(c.id) then
    raise exception 'No advance is pending for this customer' using errcode = '22023';
  end if;
  update public.customers set
    advance_paid_at = case when p_waive then null else now() end,
    advance_paid_amount = case when p_waive then null else advance_due end,
    advance_waived = coalesce(p_waive, false)
  where id = c.id returning * into c;
  perform public.notify_customer(c.id, 'all', 'account', 'info', 'You can order water now',
    case when p_waive then 'Your supplier waived the joining advance.'
         else format('Your supplier received the joining advance of ₹%s. Thank you!', to_char(c.advance_paid_amount, 'FM999999990.00')) end,
    '/app', jsonb_build_object('customer_id', c.id));
  perform public.write_audit(case when p_waive then 'customer.advance_waived' else 'customer.advance_received' end,
    'customer', c.id, v_sid, jsonb_build_object('amount', c.advance_due));
  return c;
end $$;
