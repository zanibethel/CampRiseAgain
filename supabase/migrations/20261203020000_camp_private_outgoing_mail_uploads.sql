-- Outgoing message staging only. This does not change the incoming attachment vault.
insert into storage.buckets (id,name,public,file_size_limit)
values ('camp-mail-outgoing','camp-mail-outgoing',false,15728640);

-- Permissive grants in other applications sharing this project cannot widen the
-- dedicated Camp bucket. Objects use exactly user-id/request-id/file-id.
create policy "camp outgoing mail upload isolation" on storage.objects
as restrictive to authenticated using (
  bucket_id <> 'camp-mail-outgoing' or (
    (select auth.uid()) is not null
    and (select private.camp_rise_again_is_admin())
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
) with check (
  bucket_id <> 'camp-mail-outgoing' or (
    (select auth.uid()) is not null
    and (select private.camp_rise_again_is_admin())
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and storage.filename(name) ~ '^[0-9a-f-]{36}[.][A-Za-z0-9]{1,5}$'
    and array_length(storage.foldername(name),1)=2
    and (storage.foldername(name))[2] ~ '^[0-9a-f-]{36}$'
  )
);
create policy "camp outgoing mail no anonymous access" on storage.objects
as restrictive to anon using (bucket_id <> 'camp-mail-outgoing')
with check (bucket_id <> 'camp-mail-outgoing');
create policy "camp admins stage outgoing files" on storage.objects for insert to authenticated
with check (bucket_id = 'camp-mail-outgoing');
create policy "camp admins retrieve their outgoing files" on storage.objects for select to authenticated
using (bucket_id = 'camp-mail-outgoing');
create policy "camp admins remove their staged files" on storage.objects for delete to authenticated
using (bucket_id = 'camp-mail-outgoing');
-- Staged objects are immutable, even if another application's policy permits updates.
create policy "camp outgoing mail immutable objects" on storage.objects
as restrictive for update to public using (bucket_id <> 'camp-mail-outgoing')
with check (bucket_id <> 'camp-mail-outgoing');

-- Cleanup only locates expired staging files; deletion goes through Storage API.
create or replace function public.camp_expired_outgoing_mail_files()
returns table (object_name text)
language sql stable security invoker set search_path=pg_catalog
as $$
  select o.name from storage.objects o
  where o.bucket_id='camp-mail-outgoing' and o.created_at < now()-interval '48 hours'
  order by o.created_at, o.name limit 100;
$$;
revoke all on function public.camp_expired_outgoing_mail_files() from public, anon, authenticated;
grant execute on function public.camp_expired_outgoing_mail_files() to service_role;
