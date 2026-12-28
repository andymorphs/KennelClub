-- Private media is accessible only while the corresponding dog is visible under RLS.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('kennelclub-media','kennelclub-media',false,52428800,
  array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm'])
on conflict (id) do nothing;

create function kennelclub_private.can_access_dog_media(p_name text) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|mp4|mov|webm)$' then
    return false;
  end if;
  return exists(select 1 from public.kc_dogs d where d.id=split_part(p_name,'/',1)::uuid);
end $$;
revoke all on function kennelclub_private.can_access_dog_media(text) from public, anon;
grant execute on function kennelclub_private.can_access_dog_media(text) to authenticated;

create policy kc_media_read on storage.objects for select to authenticated
  using (bucket_id='kennelclub-media' and kennelclub_private.can_access_dog_media(name));
create policy kc_media_upload on storage.objects for insert to authenticated
  with check (bucket_id='kennelclub-media' and kennelclub_private.can_access_dog_media(name));
create policy kc_media_delete_own on storage.objects for delete to authenticated
  using (bucket_id='kennelclub-media' and owner_id=(select auth.uid())::text
    and kennelclub_private.can_access_dog_media(name));

