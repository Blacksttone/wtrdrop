-- First bill free, for customers and suppliers: no Waterdrop fee for the month you join; if you join after the 1st,
-- the next full month is free too (join 1 Dec: December free; join 28 Dec: December and January free).
-- Fees start from the bill after that. People who joined before this change keep their old free trial if it was longer.
-- Every place that checks the free period (app fees, supplier plan, trial banner, QR sticker due date) uses this one function.
create or replace function public.trial_end_date(p_joined timestamptz) returns date
language sql stable security definer set search_path = public as $$
  select case when p_joined < timestamptz '2026-12-29 00:00:00+05:30'
              then greatest(t.free_end, t.d + (select trial_days from public.platform_pricing limit 1) - 1)
              else t.free_end end
  from (
    select d, (date_trunc('month', d) + case when extract(day from d) = 1 then interval '1 month' else interval '2 months' end)::date - 1 as free_end
    from (select (p_joined at time zone 'Asia/Kolkata')::date as d) j
  ) t;
$$;
