-- =====================================================================
-- Waterdrop — who placed the order.
--  * Every order keeps the name of the person who placed it, so the
--    supplier sees "Ordered by Priya (Supervisor)" for families, stores
--    and companies.
--  * When a member (not the owner or an admin/manager) orders, the owner
--    and the admins/managers of that account get a notification.
-- =====================================================================

alter table public.orders
  add column ordered_by_name text check (ordered_by_name is null or char_length(ordered_by_name) <= 160),
  add column ordered_by_role text check (ordered_by_role is null or ordered_by_role in ('owner', 'admin', 'member'));

-- Role names shown for each kind of account.
create or replace function public.account_role_label(p_type text, p_role text) returns text
language sql immutable set search_path = public as $$
  select case p_role
    when 'owner' then 'Owner'
    when 'admin' then case when p_type = 'home' then 'Admin' else 'Manager' end
    else case when p_type = 'home' then 'Member' when p_type = 'store' then 'Staff' else 'Supervisor' end
  end;
$$;

create or replace function public.tg_order_set_orderer() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_role text;
  v_acc uuid;
begin
  if new.created_by is null then
    return new;  -- automatic orders
  end if;
  select full_name into v_name from public.profiles where id = new.created_by;
  select account_id into v_acc from public.customers where id = new.customer_id;
  if v_acc is not null then
    select role::text into v_role from public.customer_account_members
    where account_id = v_acc and user_id = new.created_by and status = 'active';
    if v_role is null and exists (select 1 from public.customer_accounts where id = v_acc and owner_id = new.created_by) then
      v_role := 'owner';
    end if;
  end if;
  new.ordered_by_name := nullif(trim(v_name), '');
  new.ordered_by_role := v_role;
  return new;
end $$;
create trigger orders_set_orderer before insert on public.orders
  for each row execute function public.tg_order_set_orderer();

-- A member ordered: tell the owner and admins/managers (not the person who ordered).
create or replace function public.tg_order_notify_account_admins() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  c public.customers;
  a public.customer_accounts;
  r record;
begin
  if new.created_by is null or new.ordered_by_role is distinct from 'member' then
    return new;
  end if;
  select * into c from public.customers where id = new.customer_id;
  select * into a from public.customer_accounts where id = c.account_id;
  if a.id is null then
    return new;
  end if;
  for r in
    select a.owner_id as user_id
    union
    select m.user_id from public.customer_account_members m
    where m.account_id = a.id and m.status = 'active' and m.role in ('owner', 'admin')
  loop
    continue when r.user_id = new.created_by;
    perform public.notify(r.user_id, 'new_order', 'info',
      format('%s ordered %s cans', coalesce(new.ordered_by_name, 'A member'), new.quantity),
      format('%s (%s) ordered %s cans for %s.', coalesce(new.ordered_by_name, 'A member'),
             public.account_role_label(a.account_type::text, 'member'), new.quantity, coalesce(c.branch_name, c.customer_name)),
      '/app/orders', jsonb_build_object('order_id', new.id), 'member-order:' || new.id || ':' || r.user_id);
  end loop;
  return new;
end $$;
create trigger orders_notify_account_admins after insert on public.orders
  for each row execute function public.tg_order_notify_account_admins();
