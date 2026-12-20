-- Supplier expenses (fuel, salary, rent, cans, electricity, maintenance, other) and monthly profit.
-- Owner / manager see and record everything; delivery staff can record (and see) their own fuel etc.

create table public.supplier_expenses (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  spent_on date not null,
  category text not null check (category in ('fuel', 'salary', 'rent', 'cans', 'electricity', 'maintenance', 'other')),
  amount numeric(12,2) not null check (amount > 0 and amount <= 10000000),
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index supplier_expenses_supplier_idx on public.supplier_expenses (supplier_id, spent_on desc);
alter table public.supplier_expenses enable row level security;
create policy supplier_expenses_read on public.supplier_expenses for select to authenticated
  using (supplier_id = public.my_supplier_id() and (public.my_supplier_role() in ('owner', 'manager') or created_by = auth.uid()));
revoke insert, update, delete on public.supplier_expenses from anon, authenticated;
grant select on public.supplier_expenses to authenticated;

create or replace function public.add_expense(p_category text, p_amount numeric, p_spent_on date default null, p_note text default null)
returns public.supplier_expenses
language plpgsql security definer set search_path = public as $$
declare
  v_sid uuid := public.require_supplier_member();
  v_role text := public.my_supplier_role();
  v_day date := coalesce(p_spent_on, public.supplier_local_date());
  e public.supplier_expenses;
begin
  if v_day > public.supplier_local_date() then
    raise exception 'The date cannot be in the future' using errcode = '22023';
  end if;
  if v_role not in ('owner', 'manager') and (p_category in ('salary', 'rent') or v_day < public.supplier_local_date() - 7) then
    raise exception 'Only the owner or a manager can add this' using errcode = '42501';
  end if;
  insert into public.supplier_expenses (supplier_id, spent_on, category, amount, note, created_by)
  values (v_sid, v_day, p_category, round(p_amount, 2), nullif(left(trim(coalesce(p_note, '')), 200), ''), auth.uid())
  returning * into e;
  return e;
end $$;
revoke execute on function public.add_expense(text, numeric, date, text) from public, anon;
grant execute on function public.add_expense(text, numeric, date, text) to authenticated;

create or replace function public.delete_expense(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_sid uuid := public.require_supplier_member();
begin
  delete from public.supplier_expenses
   where id = p_id and supplier_id = v_sid
     and (public.my_supplier_role() in ('owner', 'manager') or (created_by = auth.uid() and created_at > now() - interval '1 day'));
  if not found then
    raise exception 'Expense not found or you cannot remove it' using errcode = 'P0002';
  end if;
end $$;
revoke execute on function public.delete_expense(uuid) from public, anon;
grant execute on function public.delete_expense(uuid) to authenticated;

-- Profit for a month (owner / manager): water + bottle sales, minus expenses; per can; last 6 months.
create or replace function public.supplier_profit(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_sid uuid := public.require_active_supplier();
  v_start date := date_trunc('month', coalesce(p_month, public.supplier_local_date()))::date;
  v_end date := (v_start + interval '1 month')::date;
  v_cans integer;
  v_water numeric;
  v_bottles numeric;
  v_spent numeric;
  v_series jsonb;
begin
  select coalesce(sum(confirmed_quantity + adjusted_quantity), 0), coalesce(round(sum((confirmed_quantity + adjusted_quantity) * unit_price), 2), 0)
    into v_cans, v_water
    from public.deliveries where supplier_id = v_sid and status = 'confirmed' and delivery_date >= v_start and delivery_date < v_end;
  select coalesce(round(sum(quantity * unit_price), 2), 0) into v_bottles
    from public.product_sales where supplier_id = v_sid and sale_date >= v_start and sale_date < v_end;
  select coalesce(sum(amount), 0) into v_spent
    from public.supplier_expenses where supplier_id = v_sid and spent_on >= v_start and spent_on < v_end;
  select jsonb_agg(jsonb_build_object('month', m, 'income', inc, 'expenses', exp, 'profit', inc - exp) order by m) into v_series
  from (
    select m::date as m,
      coalesce((select round(sum((confirmed_quantity + adjusted_quantity) * unit_price), 2) from public.deliveries
                 where supplier_id = v_sid and status = 'confirmed' and delivery_date >= m and delivery_date < m + interval '1 month'), 0)
      + coalesce((select round(sum(quantity * unit_price), 2) from public.product_sales
                 where supplier_id = v_sid and sale_date >= m and sale_date < m + interval '1 month'), 0) as inc,
      coalesce((select sum(amount) from public.supplier_expenses
                 where supplier_id = v_sid and spent_on >= m and spent_on < m + interval '1 month'), 0) as exp
    from generate_series(v_start - interval '5 months', v_start, interval '1 month') m
  ) s;
  return jsonb_build_object(
    'month', v_start, 'cans', v_cans, 'water', v_water, 'bottles', v_bottles, 'income', v_water + v_bottles,
    'expenses', v_spent, 'profit', v_water + v_bottles - v_spent,
    'cost_per_can', case when v_cans > 0 then round(v_spent / v_cans, 2) end,
    'profit_per_can', case when v_cans > 0 then round((v_water + v_bottles - v_spent) / v_cans, 2) end,
    'by_category', coalesce((select jsonb_object_agg(category, total) from (
        select category, sum(amount) total from public.supplier_expenses
         where supplier_id = v_sid and spent_on >= v_start and spent_on < v_end group by category) c), '{}'::jsonb),
    'series', coalesce(v_series, '[]'::jsonb));
end $$;
revoke execute on function public.supplier_profit(date) from public, anon;
grant execute on function public.supplier_profit(date) to authenticated;
