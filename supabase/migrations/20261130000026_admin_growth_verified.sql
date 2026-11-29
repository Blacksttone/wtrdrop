-- =====================================================================
-- Waterdrop — owner tools: "Verified" badge for suppliers (set by the
-- Waterdrop admin after a phone call) and a growth dashboard.
-- =====================================================================

-- Separate table so suppliers can never mark themselves verified.
create table public.supplier_verification (
  supplier_id uuid primary key references public.suppliers (id) on delete cascade,
  verified_at timestamptz not null default now(),
  verified_by uuid references public.profiles (id)
);
alter table public.supplier_verification enable row level security;
create policy supplier_verification_read on public.supplier_verification for select to authenticated using (true);

create or replace function public.admin_set_supplier_verified(p_supplier_id uuid, p_verified boolean, p_note text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare v_owner uuid;
begin
  perform public.require_admin();
  select owner_id into v_owner from public.suppliers where id = p_supplier_id;
  if v_owner is null then
    raise exception 'Supplier not found' using errcode = 'P0002';
  end if;
  if p_verified then
    insert into public.supplier_verification (supplier_id, verified_by) values (p_supplier_id, auth.uid())
    on conflict (supplier_id) do update set verified_at = now(), verified_by = auth.uid();
    perform public.notify(v_owner, 'account', 'info', 'Your business is verified ✓',
      'Waterdrop verified your business. Customers now see a Verified badge.', '/supplier', '{}'::jsonb);
  else
    delete from public.supplier_verification where supplier_id = p_supplier_id;
  end if;
  perform public.write_audit(case when p_verified then 'supplier.verified' else 'supplier.unverified' end,
    'supplier', p_supplier_id, p_supplier_id, jsonb_build_object('note', left(p_note, 500)));
  return p_verified;
end $$;

drop function public.admin_list_suppliers();
create or replace function public.admin_list_suppliers()
returns table (id uuid, business_name text, business_code text, owner_name text, phone text, email text,
               status public.supplier_status, plan_name text, customers bigint, created_at timestamptz, verified_at timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.business_name, s.business_code, s.owner_name, s.phone, s.email, s.status, p.name,
         (select count(*) from public.customers c where c.supplier_id = s.id), s.created_at,
         (select v.verified_at from public.supplier_verification v where v.supplier_id = s.id)
  from public.suppliers s left join public.subscription_plans p on p.id = s.plan_id
  where public.is_admin()
  order by s.created_at desc;
$$;

drop function public.search_suppliers(text);
create or replace function public.search_suppliers(p_query text default null)
returns table (supplier_id uuid, business_name text, delivery_area text, address text, logo_url text, verified boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_auth();
  return query
  select s.id, s.business_name, s.delivery_area, s.address, s.logo_url,
         exists (select 1 from public.supplier_verification v where v.supplier_id = s.id)
  from public.suppliers s
  where s.status = 'active' and s.listed
    and (coalesce(trim(p_query), '') = ''
         or s.business_name ilike '%' || trim(p_query) || '%'
         or s.delivery_area ilike '%' || trim(p_query) || '%'
         or s.address ilike '%' || trim(p_query) || '%')
  order by s.business_name
  limit 30;
end $$;

create or replace function public.my_supplier_quality(p_customer_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare c public.customers := public.customer_for_actor(p_customer_id, true);
begin
  return (select jsonb_build_object('business_name', s.business_name, 'quality', st.water_quality,
                                    'verified', exists (select 1 from public.supplier_verification v where v.supplier_id = s.id),
                                    'rating', (select to_jsonb(r) from public.supplier_rating(s.id) r))
          from public.suppliers s join public.supplier_settings st on st.supplier_id = s.id where s.id = c.supplier_id);
end $$;

-- Growth dashboard for the Waterdrop owner.
create or replace function public.admin_growth() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform public.require_admin();
  return jsonb_build_object(
    'months', (select jsonb_agg(jsonb_build_object(
        'month', m.month,
        'new_suppliers', (select count(*) from public.suppliers where date_trunc('month', created_at at time zone 'Asia/Kolkata')::date = m.month),
        'new_customers', (select count(*) from public.customers where date_trunc('month', created_at at time zone 'Asia/Kolkata')::date = m.month),
        'active_suppliers', (select count(distinct supplier_id) from public.deliveries where status = 'confirmed' and date_trunc('month', delivery_date)::date = m.month),
        'cans', (select coalesce(sum(confirmed_quantity + adjusted_quantity), 0) from public.deliveries where status = 'confirmed' and date_trunc('month', delivery_date)::date = m.month),
        'income', (select coalesce(sum(total), 0) from public.platform_invoices where month = m.month and status <> 'waived'),
        'income_paid', (select coalesce(sum(total), 0) from public.platform_invoices where month = m.month and status = 'paid')
      ) order by m.month)
      from (select generate_series(date_trunc('month', v_today) - interval '11 months', date_trunc('month', v_today), interval '1 month')::date as month) m),
    'totals', jsonb_build_object(
        'suppliers', (select count(*) from public.suppliers where status = 'active'),
        'verified', (select count(*) from public.supplier_verification),
        'customers', (select count(*) from public.customers where status = 'active'),
        'unpaid_income', (select coalesce(sum(total), 0) from public.platform_invoices where status = 'unpaid')),
    -- Suppliers that delivered before but nothing in the last 30 days.
    'churn', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('supplier_id', s.id, 'business_name', s.business_name, 'phone', s.phone,
                                  'last_delivery', max(d.delivery_date)) as x
        from public.suppliers s join public.deliveries d on d.supplier_id = s.id and d.status = 'confirmed'
        where s.status = 'active'
        group by s.id, s.business_name, s.phone
        having max(d.delivery_date) < v_today - 30
        order by max(d.delivery_date) limit 30) t), '[]'::jsonb),
    'overdue', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('invoice_id', i.id, 'invoice_number', i.invoice_number, 'supplier_id', s.id,
                                  'business_name', s.business_name, 'phone', s.phone, 'month', i.month, 'total', i.total,
                                  'days', v_today - i.due_date) as x
        from public.platform_invoices i join public.suppliers s on s.id = i.supplier_id
        where i.status = 'unpaid' and i.due_date < v_today
        order by i.due_date limit 50) t), '[]'::jsonb)
  );
end $$;

do $$
declare f text;
begin
  foreach f in array array['public.admin_set_supplier_verified(uuid, boolean, text)', 'public.admin_list_suppliers()',
                           'public.search_suppliers(text)', 'public.my_supplier_quality(uuid)', 'public.admin_growth()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
