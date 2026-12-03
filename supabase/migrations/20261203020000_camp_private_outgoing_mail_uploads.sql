-- Outgoing message staging only. This does not change the incoming attachment vault.
insert into storage.buckets (id,name,public,file_size_limit)
values ('camp-mail-outgoing','camp-mail-outgoing',false,25000000);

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

-- The scheduler token is generated inside Vault. It is not shipped to a browser,
-- passed to a deployment service, or returned to a caller.
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'),
  'camp_mail_cleanup_token', 'Camp outgoing attachment expiration only');

-- Scoped service-only RPC: verify that the caller knows the private scheduler
-- token, then return only expired keys in this one bucket.
create function public.camp_expired_outgoing_mail_files(cleanup_token text)
returns jsonb
language sql stable security definer set search_path=pg_catalog
as $$
  select case when cleanup_token ~ '^[0-9a-f]{64}$' and exists (
    select 1 from vault.decrypted_secrets v
    where v.name='camp_mail_cleanup_token'
    and extensions.digest(v.decrypted_secret, 'sha256')=extensions.digest(cleanup_token, 'sha256')
  ) then coalesce((
    select jsonb_agg(x.name) from (
      select o.name from storage.objects o
      where o.bucket_id='camp-mail-outgoing' and o.created_at < now()-interval '48 hours'
      order by o.created_at, o.name limit 100
    ) x
  ),'[]'::jsonb) else null end;
$$;
revoke all on function public.camp_expired_outgoing_mail_files(text) from public, anon, authenticated;
grant execute on function public.camp_expired_outgoing_mail_files(text) to service_role;

select cron.schedule('camp-mail-staging-cleanup','*/15 * * * *',$job$
  select net.http_post(
    url := 'https://yufptpfiwdbzzrvhkvux.supabase.co/functions/v1/camp-mail-staging-cleanup',
    headers := jsonb_build_object('Authorization','Bearer '||(
      select decrypted_secret from vault.decrypted_secrets where name='camp_mail_cleanup_token'
    )),
    timeout_milliseconds := 20000
  );
$job$);
