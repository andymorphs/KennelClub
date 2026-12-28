-- A dog can be shared with several verified customer accounts.
create table kennelclub_private.dog_owners (
  dog_id uuid not null references public.kc_dogs(id) on delete cascade,
  user_id uuid not null references kennelclub_private.customers(user_id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key(dog_id,user_id)
);
create index kc_dog_owners_user_idx on kennelclub_private.dog_owners(user_id);
alter table kennelclub_private.dog_owners enable row level security;
revoke all on kennelclub_private.dog_owners from public, anon, authenticated;
insert into kennelclub_private.dog_owners(dog_id,user_id)
  select d.id,c.user_id from public.kc_dogs d join kennelclub_private.customers c on c.user_id=d.owner_user_id
  on conflict do nothing;

create function kennelclub_private.sync_primary_dog_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if old.owner_user_id is distinct from new.owner_user_id and old.owner_user_id is not null then
      delete from kennelclub_private.dog_owners where dog_id=new.id and user_id=old.owner_user_id;
    end if;
  end if;
  if new.owner_user_id is not null then
    insert into kennelclub_private.dog_owners(dog_id,user_id) values(new.id,new.owner_user_id)
      on conflict do nothing;
  end if;
  return new;
end $$;
revoke all on function kennelclub_private.sync_primary_dog_owner() from public, anon, authenticated;
create trigger kc_sync_primary_owner after insert or update of owner_user_id on public.kc_dogs
  for each row execute function kennelclub_private.sync_primary_dog_owner();

create function kennelclub_private.is_dog_owner(p_dog uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select kennelclub_private.customer_email() is not null and exists(
  select 1 from kennelclub_private.dog_owners where dog_id=p_dog and user_id=(select auth.uid())
) $$;
revoke all on function kennelclub_private.is_dog_owner(uuid) from public, anon;
grant execute on function kennelclub_private.is_dog_owner(uuid) to authenticated;
drop policy kc_dogs_read on public.kc_dogs;
create policy kc_dogs_read on public.kc_dogs for select to authenticated using (
  (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()))
  or (not (select kennelclub_private.is_staff()) and kennelclub_private.is_dog_owner(id))
);

alter table kennelclub_private.owner_claim_codes add column target_email text;
update kennelclub_private.owner_claim_codes c set target_email=d.owner_email
  from public.kc_dogs d where d.id=c.dog_id;
alter table kennelclub_private.owner_claim_codes alter column target_email set not null;
alter table kennelclub_private.owner_claim_codes drop constraint owner_claim_codes_dog_id_key;
alter table kennelclub_private.owner_claim_codes add unique(dog_id,target_email);

create function kennelclub_private.kc_create_owner_code(p_dog uuid,p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare k uuid:=kennelclub_private.my_kennel_id(); e text:=lower(trim(p_email)); raw_code text;
begin
  if k is null then raise exception 'Staff access required'; end if;
  if e is null or char_length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid owner email';
  end if;
  perform 1 from public.kc_dogs where id=p_dog and kennel_id=k and kennel_linked for update;
  if not found then raise exception 'Dog unavailable'; end if;
  if exists(select 1 from kennelclub_private.dog_owners o join kennelclub_private.customers c on c.user_id=o.user_id
    where o.dog_id=p_dog and c.email=e) then raise exception 'This owner is already linked'; end if;
  raw_code:=upper(substr(replace(pg_catalog.gen_random_uuid()::text,'-','') ||
    replace(pg_catalog.gen_random_uuid()::text,'-',''),1,20));
  delete from kennelclub_private.owner_claim_codes where dog_id=p_dog and target_email=e;
  insert into kennelclub_private.owner_claim_codes(code_hash,dog_id,target_email,expires_at)
    values(encode(sha256(convert_to(raw_code,'UTF8')),'hex'),p_dog,e,now()+interval '7 days');
  return substr(raw_code,1,5)||'-'||substr(raw_code,6,5)||'-'||substr(raw_code,11,5)||'-'||substr(raw_code,16,5);
end $$;
create or replace function kennelclub_private.kc_create_owner_code(p_dog uuid) returns text
language sql security definer set search_path = '' as $$
  select kennelclub_private.kc_create_owner_code(p_dog,(select owner_email from public.kc_dogs where id=p_dog))
$$;

create or replace function kennelclub_private.kc_claim_dog(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid:=(select auth.uid()); e text:=kennelclub_private.customer_email();
  raw_code text; tries integer; dog uuid;
begin
  if u is null or e is null or kennelclub_private.is_staff() then raise exception 'Verified customer access required'; end if;
  insert into kennelclub_private.share_attempts(user_id,window_start,attempts) values(u,now(),1)
  on conflict (user_id) do update set
    attempts=case when kennelclub_private.share_attempts.window_start<now()-interval '15 minutes'
      then 1 else kennelclub_private.share_attempts.attempts+1 end,
    window_start=case when kennelclub_private.share_attempts.window_start<now()-interval '15 minutes'
      then now() else kennelclub_private.share_attempts.window_start end returning attempts into tries;
  if tries>20 then return null; end if;
  raw_code:=upper(regexp_replace(coalesce(p_code,''),'[-[:space:]]','','g'));
  if raw_code !~ '^[0-9A-F]{20}$' then return null; end if;
  select dog_id into dog from kennelclub_private.owner_claim_codes
    where code_hash=encode(sha256(convert_to(raw_code,'UTF8')),'hex')
      and target_email=e and expires_at>now() for update;
  if dog is null then return null; end if;
  perform 1 from public.kc_dogs where id=dog and kennel_linked for update;
  if not found then return null; end if;
  if exists(select 1 from kennelclub_private.dog_owners where dog_id=dog and user_id=u) then return null; end if;
  insert into kennelclub_private.dog_owners(dog_id,user_id) values(dog,u);
  update public.kc_dogs set owner_user_id=u where id=dog and owner_user_id is null and owner_email=e;
  delete from kennelclub_private.owner_claim_codes where dog_id=dog and target_email=e;
  return dog;
end $$;

create function kennelclub_private.kc_list_dog_owners(p_dog uuid)
returns table(user_id uuid,email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.kc_dogs where id=p_dog and kennel_linked
    and kennel_id=kennelclub_private.my_kennel_id()) then raise exception 'Staff access required'; end if;
  return query select c.user_id,c.email from kennelclub_private.dog_owners o
    join kennelclub_private.customers c on c.user_id=o.user_id where o.dog_id=p_dog order by o.added_at,c.email;
end $$;
create function kennelclub_private.kc_remove_dog_owner(p_dog uuid,p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e text;
begin
  if not exists(select 1 from public.kc_dogs where id=p_dog and kennel_linked
    and kennel_id=kennelclub_private.my_kennel_id() for update) then raise exception 'Staff access required'; end if;
  select email into e from kennelclub_private.customers where user_id=p_user;
  delete from kennelclub_private.dog_owners where dog_id=p_dog and user_id=p_user;
  if not found then raise exception 'Owner not found'; end if;
  update public.kc_dogs set owner_user_id=null where id=p_dog and owner_user_id=p_user;
  delete from kennelclub_private.owner_claim_codes where dog_id=p_dog and target_email=e;
end $$;

create function public.kc_create_owner_code(p_dog uuid,p_email text) returns text
language sql security invoker set search_path = '' as $$ select kennelclub_private.kc_create_owner_code(p_dog,p_email) $$;
create function public.kc_list_dog_owners(p_dog uuid) returns table(user_id uuid,email text)
language sql stable security invoker set search_path = '' as $$ select * from kennelclub_private.kc_list_dog_owners(p_dog) $$;
create function public.kc_remove_dog_owner(p_dog uuid,p_user uuid) returns void
language sql security invoker set search_path = '' as $$ select kennelclub_private.kc_remove_dog_owner(p_dog,p_user) $$;

revoke all on function kennelclub_private.kc_create_owner_code(uuid,text),
  kennelclub_private.kc_list_dog_owners(uuid), kennelclub_private.kc_remove_dog_owner(uuid,uuid),
  public.kc_create_owner_code(uuid,text),public.kc_list_dog_owners(uuid),public.kc_remove_dog_owner(uuid,uuid)
  from public, anon;
grant execute on function kennelclub_private.kc_create_owner_code(uuid,text),
  kennelclub_private.kc_list_dog_owners(uuid), kennelclub_private.kc_remove_dog_owner(uuid,uuid),
  public.kc_create_owner_code(uuid,text),public.kc_list_dog_owners(uuid),public.kc_remove_dog_owner(uuid,uuid)
  to authenticated;

