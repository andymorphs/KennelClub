-- Share kennel-created dogs with verified owners using one-time codes.
create table kennelclub_private.owner_claim_codes (
  code_hash text primary key,
  dog_id uuid not null unique references public.kc_dogs(id) on delete cascade,
  expires_at timestamptz not null
);
alter table kennelclub_private.owner_claim_codes enable row level security;
revoke all on kennelclub_private.owner_claim_codes from public, anon, authenticated;

-- Preserve access for owners who already had verified legacy access.
update public.kc_dogs d set owner_user_id=c.user_id
from kennelclub_private.customers c
where d.owner_user_id is null and d.kennel_linked and d.owner_email=c.email;

alter table kennelclub_private.invites add column kennel_id uuid references kennelclub_private.kennels(id);
update kennelclub_private.invites i set kennel_id=(
  select d.kennel_id from public.kc_dogs d where d.owner_email=i.email and d.kennel_linked limit 1
) where (select count(distinct d.kennel_id) from public.kc_dogs d
  where d.owner_email=i.email and d.kennel_linked)=1;

drop policy kc_dogs_read on public.kc_dogs;
create policy kc_dogs_read on public.kc_dogs for select to authenticated using (
  (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()))
  or (not (select kennelclub_private.is_staff()) and owner_user_id=(select auth.uid())
    and (select kennelclub_private.customer_email()) is not null)
);
-- Ownership and kennel assignment may only be changed by the checked functions.
revoke insert, update on public.kc_dogs from authenticated;
grant insert(name,breed,owner,owner_email,kennel,start_date,end_date,status,notes,photo),
  update(name,breed,owner,owner_email,kennel,start_date,end_date,status,notes,photo)
  on public.kc_dogs to authenticated;

create or replace function kennelclub_private.kc_create_invite(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e text:=lower(trim(p_email)); t uuid; k uuid:=kennelclub_private.my_kennel_id();
begin
  if k is null then raise exception 'Staff access required'; end if;
  if not exists(select 1 from public.kc_dogs where owner_email=e and kennel_id=k) then
    raise exception 'Owner not found';
  end if;
  if exists(select 1 from kennelclub_private.customers where email=e) then raise exception 'Owner already registered'; end if;
  delete from kennelclub_private.invites where email=e;
  insert into kennelclub_private.invites(email,expires_at,kennel_id)
    values(e,now()+interval '48 hours',k) returning token into t;
  return t;
end $$;
create or replace function kennelclub_private.kc_accept_invite(p_token uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e text; invited text; k uuid; u uuid:=(select auth.uid());
begin
  if u is null or kennelclub_private.is_staff() then raise exception 'Customer sign in required'; end if;
  select lower(email) into e from auth.users where id=u and email_confirmed_at is not null;
  if e is null then raise exception 'Verified email required'; end if;
  select email,kennel_id into invited,k from kennelclub_private.invites
    where token=p_token and expires_at>now() for update;
  if invited is null or invited<>e or k is null then raise exception 'Invalid invitation for this account'; end if;
  insert into kennelclub_private.customers(user_id,email) values(u,e)
    on conflict (user_id) do update set email=excluded.email;
  update public.kc_dogs set owner_user_id=u where kennel_id=k and owner_email=e and owner_user_id is null;
  delete from kennelclub_private.invites where token=p_token;
end $$;

create function kennelclub_private.kc_create_owner_code(p_dog uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare k uuid:=kennelclub_private.my_kennel_id(); raw_code text;
begin
  if k is null then raise exception 'Staff access required'; end if;
  perform 1 from public.kc_dogs where id=p_dog and kennel_id=k and kennel_linked
    and owner_user_id is null for update;
  if not found then raise exception 'Dog is already linked or unavailable'; end if;
  raw_code:=upper(substr(replace(pg_catalog.gen_random_uuid()::text,'-','') ||
    replace(pg_catalog.gen_random_uuid()::text,'-',''),1,20));
  delete from kennelclub_private.owner_claim_codes where dog_id=p_dog;
  insert into kennelclub_private.owner_claim_codes(code_hash,dog_id,expires_at)
    values(encode(sha256(convert_to(raw_code,'UTF8')),'hex'),p_dog,now()+interval '7 days');
  return substr(raw_code,1,5)||'-'||substr(raw_code,6,5)||'-'||substr(raw_code,11,5)||'-'||substr(raw_code,16,5);
end $$;

create function kennelclub_private.kc_claim_dog(p_code text) returns uuid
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
    where code_hash=encode(sha256(convert_to(raw_code,'UTF8')),'hex') and expires_at>now() for update;
  if dog is null then return null; end if;
  update public.kc_dogs set owner_user_id=u
    where id=dog and kennel_linked and owner_user_id is null and owner_email=e;
  if not found then return null; end if;
  delete from kennelclub_private.owner_claim_codes where dog_id=dog;
  return dog;
end $$;

create function public.kc_create_owner_code(p_dog uuid) returns text
language sql security invoker set search_path = '' as $$ select kennelclub_private.kc_create_owner_code(p_dog) $$;
create function public.kc_claim_dog(p_code text) returns uuid
language sql security invoker set search_path = '' as $$ select kennelclub_private.kc_claim_dog(p_code) $$;
revoke all on function kennelclub_private.kc_create_owner_code(uuid), kennelclub_private.kc_claim_dog(text),
  public.kc_create_owner_code(uuid), public.kc_claim_dog(text) from public, anon;
grant execute on function kennelclub_private.kc_create_owner_code(uuid), kennelclub_private.kc_claim_dog(text),
  public.kc_create_owner_code(uuid), public.kc_claim_dog(text) to authenticated;

