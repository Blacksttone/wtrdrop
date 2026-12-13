-- =====================================================================
-- Waterdrop — confirm a delivery straight from the phone notification.
-- The push for "please confirm your delivery" carries a one-time token.
-- The notification's Confirm button sends it back; the delivery is confirmed
-- with the cans the supplier recorded, without opening the app.
-- Tokens are random (244 bits), stored only as a SHA-256 hash, single-use,
-- and expire after 3 days. To change the count, the customer opens the app.
-- =====================================================================
create table if not exists public.delivery_confirm_tokens (
  token_hash text primary key,
  delivery_id uuid not null references public.deliveries (id) on delete cascade,
  expires_at timestamptz not null default now() + interval '3 days',
  created_at timestamptz not null default now()
);
create index if not exists delivery_confirm_tokens_delivery_idx on public.delivery_confirm_tokens (delivery_id);
alter table public.delivery_confirm_tokens enable row level security;  -- no policies: functions only
revoke all on public.delivery_confirm_tokens from anon, authenticated;

-- Called by the notification sender (service role) for each push.
create or replace function public.mint_delivery_confirm_token(p_delivery_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare v_token text := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
begin
  if not exists (select 1 from public.deliveries where id = p_delivery_id and status = 'awaiting_confirmation') then
    return null;
  end if;
  delete from public.delivery_confirm_tokens where expires_at < now();
  insert into public.delivery_confirm_tokens (token_hash, delivery_id)
  values (encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_delivery_id);
  return v_token;
end $$;
revoke execute on function public.mint_delivery_confirm_token(uuid) from public, anon, authenticated;
grant execute on function public.mint_delivery_confirm_token(uuid) to service_role;

-- The notification's Confirm button. Works without a login: the token is the proof.
create or replace function public.confirm_delivery_by_token(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.delivery_confirm_tokens;
  d public.deliveries;
  v_user uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  select * into t from public.delivery_confirm_tokens
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  if t.token_hash is null or t.expires_at < now() then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  delete from public.delivery_confirm_tokens where delivery_id = t.delivery_id;  -- single use, all copies
  select * into d from public.deliveries where id = t.delivery_id;
  if d.status = 'confirmed' then
    return jsonb_build_object('ok', true, 'quantity', d.confirmed_quantity, 'already', true);
  end if;
  if d.status <> 'awaiting_confirmation' then
    return jsonb_build_object('ok', false, 'reason', 'not_waiting');
  end if;
  -- Record it as confirmed by the customer who owns the account.
  select user_id into v_user from public.customers where id = d.customer_id;
  if v_user is not null then perform set_config('request.jwt.claim.sub', v_user::text, true); end if;
  d := public.apply_delivery_confirmation(d.id, d.actual_quantity, 'Confirmed from the phone notification', false);
  return jsonb_build_object('ok', true, 'quantity', d.confirmed_quantity);
end $$;
revoke execute on function public.confirm_delivery_by_token(text) from public;
grant execute on function public.confirm_delivery_by_token(text) to anon, authenticated, service_role;
