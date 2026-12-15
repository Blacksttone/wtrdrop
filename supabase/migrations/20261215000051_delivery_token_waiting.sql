-- 2-hour reminder check: is this delivery still waiting for the customer? (token = proof; no login)
create or replace function public.delivery_token_waiting(p_token text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('waiting', exists (
    select 1 from public.delivery_confirm_tokens t join public.deliveries d on d.id = t.delivery_id
     where p_token ~ '^[0-9a-f]{64}$' and t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
       and t.expires_at > now() and d.status = 'awaiting_confirmation'));
$$;
revoke execute on function public.delivery_token_waiting(text) from public;
grant execute on function public.delivery_token_waiting(text) to anon, authenticated, service_role;
