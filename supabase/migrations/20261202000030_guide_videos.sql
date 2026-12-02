-- =====================================================================
-- Waterdrop — public "guides" bucket for the app demo videos shown on the
-- App guide page (kept out of the APK). Anyone can watch; only admins upload.
-- =====================================================================
do $$
begin
  if not exists (select 1 from information_schema.schemata where schema_name = 'storage') then
    raise notice 'storage schema not present; skipping guides bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('guides', 'guides', true, 52428800, array['video/mp4', 'video/webm', 'image/jpeg', 'image/png'])
  on conflict (id) do nothing;
  execute $p$ create policy "guides are public" on storage.objects for select
    using (bucket_id = 'guides') $p$;
  execute $p$ create policy "admins upload guides" on storage.objects for insert to authenticated
    with check (bucket_id = 'guides' and public.is_admin()) $p$;
  execute $p$ create policy "admins update guides" on storage.objects for update to authenticated
    using (bucket_id = 'guides' and public.is_admin()) $p$;
  execute $p$ create policy "admins delete guides" on storage.objects for delete to authenticated
    using (bucket_id = 'guides' and public.is_admin()) $p$;
end $$;
