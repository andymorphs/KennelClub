-- The primary owner can also invite co-owners, including for a private dog.
create or replace function kennelclub_private.kc_create_owner_code(p_dog uuid,p_email text) returns text
language plpgsql security definer set search_path = '' as $$
declare k uuid:=kennelclub_private.my_kennel_id(); e text:=lower(trim(p_email)); raw_code text;
begin
  if e is null or char_length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid owner email';
  end if;
  perform 1 from public.kc_dogs where id=p_dog and (
    (kennel_linked and kennel_id=k) or
    (not kennelclub_private.is_staff() and kennelclub_private.customer_email() is not null
      and owner_user_id=(select auth.uid()))
  ) for update;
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

create or replace function kennelclub_private.kc_list_dog_owners(p_dog uuid)
returns table(user_id uuid,email text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.kc_dogs where id=p_dog and (
    (kennel_linked and kennel_id=kennelclub_private.my_kennel_id()) or
    (not kennelclub_private.is_staff() and kennelclub_private.customer_email() is not null
      and owner_user_id=(select auth.uid()))
  )) then raise exception 'Owner management access required'; end if;
  return query select c.user_id,c.email from kennelclub_private.dog_owners o
    join kennelclub_private.customers c on c.user_id=o.user_id where o.dog_id=p_dog order by o.added_at,c.email;
end $$;

create or replace function kennelclub_private.kc_remove_dog_owner(p_dog uuid,p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare primary_user uuid; k uuid; linked boolean; e text; next_user uuid; next_email text;
begin
  select owner_user_id,kennel_id,kennel_linked into primary_user,k,linked
    from public.kc_dogs where id=p_dog for update;
  if not found or not (
    coalesce(linked and k=kennelclub_private.my_kennel_id(),false) or
    coalesce(not kennelclub_private.is_staff() and kennelclub_private.customer_email() is not null
      and primary_user=(select auth.uid()),false)
  ) then raise exception 'Owner management access required'; end if;
  if p_user=primary_user and not kennelclub_private.is_staff() then
    raise exception 'The primary owner cannot remove their own access';
  end if;
  select email into e from kennelclub_private.customers where user_id=p_user;
  delete from kennelclub_private.dog_owners where dog_id=p_dog and user_id=p_user;
  if not found then raise exception 'Owner not found'; end if;
  delete from kennelclub_private.owner_claim_codes where dog_id=p_dog and target_email=e;
  if primary_user=p_user then
    delete from kennelclub_private.owner_claim_codes where dog_id=p_dog;
    select o.user_id,c.email into next_user,next_email from kennelclub_private.dog_owners o
      join kennelclub_private.customers c on c.user_id=o.user_id where o.dog_id=p_dog
      order by o.added_at,o.user_id limit 1;
    update public.kc_dogs set owner_user_id=next_user,
      owner_email=coalesce(next_email,owner_email),
      owner=coalesce((select left(nullif(trim(raw_user_meta_data->>'display_name'),''),80)
        from auth.users where id=next_user),next_email,owner)
      where id=p_dog;
  end if;
end $$;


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
  perform 1 from public.kc_dogs where id=dog for update;
  if not found then return null; end if;
  if exists(select 1 from kennelclub_private.dog_owners where dog_id=dog and user_id=u) then return null; end if;
  insert into kennelclub_private.dog_owners(dog_id,user_id) values(dog,u);
  update public.kc_dogs set owner_user_id=u where id=dog and owner_user_id is null and owner_email=e;
  delete from kennelclub_private.owner_claim_codes where dog_id=dog and target_email=e;
  return dog;
end $$;

