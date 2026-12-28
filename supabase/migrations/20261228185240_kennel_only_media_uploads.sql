-- Owners can view their dog's updates. Only its assigned kennel can upload media.
create function kennelclub_private.can_manage_dog_media(p_name text) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not kennelclub_private.can_access_dog_media(p_name) then return false; end if;
  return exists(select 1 from public.kc_dogs d
    where d.id=split_part(p_name,'/',1)::uuid and d.kennel_linked
      and d.kennel_id=(select kennelclub_private.my_kennel_id()));
end $$;
revoke all on function kennelclub_private.can_manage_dog_media(text) from public, anon;
grant execute on function kennelclub_private.can_manage_dog_media(text) to authenticated;

drop policy kc_media_upload on storage.objects;
create policy kc_media_upload on storage.objects for insert to authenticated
  with check (bucket_id='kennelclub-media' and kennelclub_private.can_manage_dog_media(name));
drop policy kc_media_delete_own on storage.objects;
create policy kc_media_delete_own on storage.objects for delete to authenticated
  using (bucket_id='kennelclub-media' and owner_id=(select auth.uid())::text
    and kennelclub_private.can_manage_dog_media(name));

