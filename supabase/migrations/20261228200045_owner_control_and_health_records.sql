-- Keep care updates with their originating kennel when a dog moves.
alter table public.kc_logs add column kennel_id uuid references kennelclub_private.kennels(id);
update public.kc_logs l set kennel_id=d.kennel_id from public.kc_dogs d where d.id=l.dog_id;
create function kennelclub_private.stamp_log_kennel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if new.dog_id is distinct from old.dog_id or new.kennel_id is distinct from old.kennel_id then
      raise exception 'Care update assignment cannot be changed';
    end if;
  else
    select kennel_id into new.kennel_id from public.kc_dogs where id=new.dog_id and kennel_linked;
    if new.kennel_id is null then raise exception 'Linked dog required'; end if;
  end if;
  return new;
end $$;
revoke all on function kennelclub_private.stamp_log_kennel() from public, anon, authenticated;
create trigger kc_stamp_log_kennel before insert or update on public.kc_logs
  for each row execute function kennelclub_private.stamp_log_kennel();

drop policy kc_logs_read on public.kc_logs;
create policy kc_logs_read on public.kc_logs for select to authenticated using (
  (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(dog_id))
  or (kennel_id=(select kennelclub_private.my_kennel_id()) and exists(
    select 1 from public.kc_dogs d where d.id=dog_id and d.kennel_linked
      and d.kennel_id=(select kennelclub_private.my_kennel_id())))
);
drop policy kc_logs_update on public.kc_logs;
create policy kc_logs_update on public.kc_logs for update to authenticated
  using (kennel_id=(select kennelclub_private.my_kennel_id()) and exists(
    select 1 from public.kc_dogs d where d.id=dog_id and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id())))
  with check (kennel_id=(select kennelclub_private.my_kennel_id()) and exists(
    select 1 from public.kc_dogs d where d.id=dog_id and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id())));
drop policy kc_logs_delete on public.kc_logs;
create policy kc_logs_delete on public.kc_logs for delete to authenticated using (
  kennel_id=(select kennelclub_private.my_kennel_id()) and exists(
    select 1 from public.kc_dogs d where d.id=dog_id and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id()))
);

-- A primary owner can end the link without deleting the dog or its history.
create function kennelclub_private.detach_dog(p_dog uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if kennelclub_private.is_staff() or kennelclub_private.customer_email() is null then
    raise exception 'Verified owner access required';
  end if;
  perform 1 from public.kc_dogs where id=p_dog and owner_user_id=(select auth.uid())
    and kennel_linked for update;
  if not found then raise exception 'Linked dog or primary owner not found'; end if;
  delete from kennelclub_private.share_codes where dog_id=p_dog;
  delete from kennelclub_private.owner_claim_codes where dog_id=p_dog;
  update public.kc_dogs set kennel_linked=false,kennel_id=null,kennel='',status='Checked out'
    where id=p_dog;
end $$;
create function public.kc_detach_dog(p_dog uuid) returns void
language sql security invoker set search_path = '' as $$ select kennelclub_private.detach_dog(p_dog) $$;
revoke all on function kennelclub_private.detach_dog(uuid),public.kc_detach_dog(uuid) from public, anon;
grant execute on function kennelclub_private.detach_dog(uuid),public.kc_detach_dog(uuid) to authenticated;

-- On a new attachment, use the receiving kennel and a fresh booking state.
create or replace function kennelclub_private.kc_attach_dog(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid:=(select auth.uid()); k uuid:=kennelclub_private.my_kennel_id();
  raw_code text; tries integer; dog uuid;
begin
  if u is null or k is null then raise exception 'Staff access required'; end if;
  insert into kennelclub_private.share_attempts(user_id,window_start,attempts) values(u,now(),1)
  on conflict (user_id) do update set
    attempts=case when kennelclub_private.share_attempts.window_start < now()-interval '15 minutes'
      then 1 else kennelclub_private.share_attempts.attempts+1 end,
    window_start=case when kennelclub_private.share_attempts.window_start < now()-interval '15 minutes'
      then now() else kennelclub_private.share_attempts.window_start end returning attempts into tries;
  if tries>20 then return null; end if;
  raw_code:=upper(regexp_replace(coalesce(p_code,''),'[-[:space:]]','','g'));
  if raw_code !~ '^[0-9A-F]{20}$' then return null; end if;
  select dog_id into dog from kennelclub_private.share_codes
    where code_hash=encode(sha256(convert_to(raw_code,'UTF8')),'hex') and expires_at>now() for update;
  if dog is null then return null; end if;
  update public.kc_dogs set kennel_linked=true,kennel_id=k,
    kennel=(select name from kennelclub_private.kennels where id=k),
    status='Booked',start_date=current_date,end_date=current_date
    where id=dog and not kennel_linked and owner_user_id is not null;
  if not found then return null; end if;
  delete from kennelclub_private.share_codes where dog_id=dog;
  return dog;
end $$;

-- Restrict kennel care attachments to their originating kennel.
create or replace function kennelclub_private.can_access_dog_media(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare dog uuid;
begin
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|mp4|mov|webm)$' then return false; end if;
  dog:=split_part(p_name,'/',1)::uuid;
  if not kennelclub_private.is_staff() then return kennelclub_private.is_dog_owner(dog); end if;
  return exists(select 1 from public.kc_dogs d join public.kc_logs l on l.dog_id=d.id
    join public.kc_log_media m on m.log_id=l.id
    where d.id=dog and d.kennel_linked and d.kennel_id=kennelclub_private.my_kennel_id()
      and l.kennel_id=d.kennel_id and m.object_path=p_name);
end $$;
create or replace function kennelclub_private.can_manage_dog_media(p_name text) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|mp4|mov|webm)$' then return false; end if;
  return exists(select 1 from public.kc_dogs d where d.id=split_part(p_name,'/',1)::uuid
    and d.kennel_linked and d.kennel_id=(select kennelclub_private.my_kennel_id()));
end $$;
drop policy kc_media_read on storage.objects;
create policy kc_media_read on storage.objects for select to authenticated using (
  bucket_id='kennelclub-media' and (kennelclub_private.can_access_dog_media(name)
    or (owner_id=(select auth.uid())::text and kennelclub_private.can_manage_dog_media(name)))
);
drop policy kc_media_delete_kennel on storage.objects;
create policy kc_media_delete_kennel on storage.objects for delete to authenticated using (
  bucket_id='kennelclub-media' and kennelclub_private.can_manage_dog_media(name)
  and (kennelclub_private.can_access_dog_media(name) or owner_id=(select auth.uid())::text)
);

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('kennelclub-owner-records','kennelclub-owner-records',false,10485760,
  array['image/jpeg','image/png','image/webp','application/pdf']) on conflict (id) do nothing;
create table public.kc_owner_records (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.kc_dogs(id) on delete cascade,
  kind text not null check (kind in ('photo','vaccination')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  given_on date, due_on date,
  veterinarian text not null default '' check (char_length(veterinarian)<=160),
  notes text not null default '' check (char_length(notes)<=2000),
  attachment_path text unique,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  check (kind<>'photo' or attachment_path is not null),
  check (kind<>'vaccination' or given_on is not null),
  check (due_on is null or (given_on is not null and due_on>=given_on)),
  check (attachment_path is null or (attachment_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$'
    and split_part(attachment_path,'/',1)=dog_id::text
    and (kind<>'photo' or attachment_path !~ '[.]pdf$')))
);
create index kc_owner_records_dog_idx on public.kc_owner_records(dog_id,created_at desc);
alter table public.kc_owner_records enable row level security;
revoke all on public.kc_owner_records from public, anon, authenticated;
grant select,delete on public.kc_owner_records to authenticated;
grant insert(dog_id,kind,title,given_on,due_on,veterinarian,notes,attachment_path),
  update(title,given_on,due_on,veterinarian,notes) on public.kc_owner_records to authenticated;
create policy kc_owner_records_read on public.kc_owner_records for select to authenticated
  using (exists(select 1 from public.kc_dogs d where d.id=dog_id));
create policy kc_owner_records_insert on public.kc_owner_records for insert to authenticated
  with check (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(dog_id)
    and (attachment_path is null or exists(select 1 from storage.objects o
      where o.bucket_id='kennelclub-owner-records' and o.name=attachment_path)));
create policy kc_owner_records_update on public.kc_owner_records for update to authenticated
  using (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(dog_id))
  with check (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(dog_id));
create policy kc_owner_records_delete on public.kc_owner_records for delete to authenticated
  using (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(dog_id));

create function kennelclub_private.can_read_owner_record(p_name text) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_name !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|pdf)$' then return false; end if;
  return exists(select 1 from public.kc_dogs d where d.id=split_part(p_name,'/',1)::uuid);
end $$;
create function kennelclub_private.can_write_owner_record(p_name text) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not kennelclub_private.can_read_owner_record(p_name) or kennelclub_private.is_staff() then return false; end if;
  return kennelclub_private.is_dog_owner(split_part(p_name,'/',1)::uuid);
end $$;
revoke all on function kennelclub_private.can_read_owner_record(text),
  kennelclub_private.can_write_owner_record(text) from public, anon;
grant execute on function kennelclub_private.can_read_owner_record(text),
  kennelclub_private.can_write_owner_record(text) to authenticated;
create policy kc_owner_files_read on storage.objects for select to authenticated using (
  bucket_id='kennelclub-owner-records' and kennelclub_private.can_read_owner_record(name)
);
create policy kc_owner_files_insert on storage.objects for insert to authenticated with check (
  bucket_id='kennelclub-owner-records' and kennelclub_private.can_write_owner_record(name)
);
create policy kc_owner_files_delete on storage.objects for delete to authenticated using (
  bucket_id='kennelclub-owner-records' and kennelclub_private.can_write_owner_record(name)
);
