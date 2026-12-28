-- Kennel staff may edit and delete care updates for their own kennel.
grant update(type,note), delete on public.kc_logs to authenticated;
create policy kc_logs_update on public.kc_logs for update to authenticated
  using (exists(select 1 from public.kc_dogs d where d.id=dog_id
    and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id())))
  with check (exists(select 1 from public.kc_dogs d where d.id=dog_id
    and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id())));
create policy kc_logs_delete on public.kc_logs for delete to authenticated
  using (exists(select 1 from public.kc_dogs d where d.id=dog_id
    and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id())));

grant delete on public.kc_log_media to authenticated;
create policy kc_log_media_delete on public.kc_log_media for delete to authenticated
  using (kennelclub_private.can_manage_dog_media(object_path)
    and exists(select 1 from public.kc_logs l where l.id=log_id));

-- Any staff member of the assigned kennel can remove its attachments.
drop policy kc_media_delete_own on storage.objects;
create policy kc_media_delete_kennel on storage.objects for delete to authenticated
  using (bucket_id='kennelclub-media' and kennelclub_private.can_manage_dog_media(name));

