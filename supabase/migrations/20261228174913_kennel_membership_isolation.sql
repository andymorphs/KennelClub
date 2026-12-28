-- Each staff account belongs to one kennel. Existing records stay with the original kennel.
create table kennelclub_private.kennels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  is_default boolean not null default false
);
create unique index kc_one_default_kennel on kennelclub_private.kennels(is_default) where is_default;
alter table kennelclub_private.kennels enable row level security;
revoke all on kennelclub_private.kennels from public, anon, authenticated;
insert into kennelclub_private.kennels(name,is_default)
  select name,true from public.kc_settings where id=true;

create function kennelclub_private.default_kennel_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select id from kennelclub_private.kennels where is_default $$;

alter table kennelclub_private.staff add column kennel_id uuid references kennelclub_private.kennels(id);
update kennelclub_private.staff set kennel_id=kennelclub_private.default_kennel_id();
alter table kennelclub_private.staff alter column kennel_id set not null;
alter table kennelclub_private.staff alter column kennel_id set default kennelclub_private.default_kennel_id();

create function kennelclub_private.my_kennel_id() returns uuid
language sql stable security definer set search_path = ''
as $$ select kennel_id from kennelclub_private.staff where user_id=(select auth.uid()) $$;
alter table public.kc_dogs add column kennel_id uuid references kennelclub_private.kennels(id);
update public.kc_dogs set kennel_id=kennelclub_private.default_kennel_id() where kennel_linked;
alter table public.kc_dogs add constraint kc_dogs_kennel_link_check check (
  (kennel_linked and kennel_id is not null) or (not kennel_linked and kennel_id is null)
);
alter table public.kc_dogs alter column kennel_id set default kennelclub_private.my_kennel_id();
create index kc_dogs_kennel_idx on public.kc_dogs(kennel_id);

drop policy kc_dogs_read on public.kc_dogs;
drop policy kc_dogs_insert on public.kc_dogs;
drop policy kc_dogs_update on public.kc_dogs;
create policy kc_dogs_read on public.kc_dogs for select to authenticated using (
  (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()))
  or (owner_user_id=(select auth.uid()) and (select kennelclub_private.customer_email()) is not null)
  or (kennel_linked and owner_user_id is null and owner_email=(select kennelclub_private.customer_email()))
);
create policy kc_dogs_insert on public.kc_dogs for insert to authenticated with check (
  kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id())
);
create policy kc_dogs_update on public.kc_dogs for update to authenticated
  using (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()))
  with check (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()));

drop policy kc_logs_insert on public.kc_logs;
create policy kc_logs_insert on public.kc_logs for insert to authenticated with check (
  exists(select 1 from public.kc_dogs d where d.id=dog_id and d.kennel_linked
    and d.kennel_id=(select kennelclub_private.my_kennel_id()))
);

create or replace function kennelclub_private.kc_attach_dog(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); k uuid := kennelclub_private.my_kennel_id();
  raw_code text; tries integer; dog uuid;
begin
  if u is null or k is null then raise exception 'Staff access required'; end if;
  insert into kennelclub_private.share_attempts(user_id,window_start,attempts) values(u,now(),1)
  on conflict (user_id) do update set
    attempts=case when kennelclub_private.share_attempts.window_start < now()-interval '15 minutes'
      then 1 else kennelclub_private.share_attempts.attempts+1 end,
    window_start=case when kennelclub_private.share_attempts.window_start < now()-interval '15 minutes'
      then now() else kennelclub_private.share_attempts.window_start end
  returning attempts into tries;
  if tries>20 then return null; end if;
  raw_code := upper(regexp_replace(coalesce(p_code,''),'[-[:space:]]','','g'));
  if raw_code !~ '^[0-9A-F]{20}$' then return null; end if;
  select dog_id into dog from kennelclub_private.share_codes
    where code_hash=encode(sha256(convert_to(raw_code,'UTF8')),'hex') and expires_at>now() for update;
  if dog is null then return null; end if;
  update public.kc_dogs set kennel_linked=true,kennel_id=k
    where id=dog and not kennel_linked and owner_user_id is not null;
  if not found then return null; end if;
  delete from kennelclub_private.share_codes where dog_id=dog;
  return dog;
end $$;

create or replace function kennelclub_private.kc_create_invite(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e text := lower(trim(p_email)); t uuid; k uuid := kennelclub_private.my_kennel_id();
begin
  if k is null then raise exception 'Staff access required'; end if;
  if not exists(select 1 from public.kc_dogs where owner_email=e and kennel_id=k) then
    raise exception 'Owner not found';
  end if;
  if exists(select 1 from kennelclub_private.customers where email=e) then raise exception 'Owner already registered'; end if;
  delete from kennelclub_private.invites where email=e;
  insert into kennelclub_private.invites(email,expires_at) values(e,now()+interval '48 hours') returning token into t;
  return t;
end $$;

create function kennelclub_private.kc_kennel_name() returns text
language sql stable security definer set search_path = ''
as $$ select coalesce((select name from kennelclub_private.kennels where id=kennelclub_private.my_kennel_id()),'KennelClub') $$;
create function kennelclub_private.kc_set_kennel_name(p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare k uuid := kennelclub_private.my_kennel_id();
begin
  if k is null then raise exception 'Staff access required'; end if;
  update kennelclub_private.kennels set name=trim(p_name) where id=k;
end $$;
create function public.kc_kennel_name() returns text
language sql stable security invoker set search_path = ''
as $$ select kennelclub_private.kc_kennel_name() $$;
create function public.kc_set_kennel_name(p_name text) returns void
language sql security invoker set search_path = ''
as $$ select kennelclub_private.kc_set_kennel_name(p_name) $$;

revoke all on function kennelclub_private.default_kennel_id(), kennelclub_private.my_kennel_id(),
  kennelclub_private.kc_kennel_name(), kennelclub_private.kc_set_kennel_name(text),
  public.kc_kennel_name(), public.kc_set_kennel_name(text) from public, anon;
grant execute on function kennelclub_private.default_kennel_id(), kennelclub_private.my_kennel_id(),
  kennelclub_private.kc_kennel_name(), kennelclub_private.kc_set_kennel_name(text),
  public.kc_kennel_name(), public.kc_set_kennel_name(text) to authenticated;
-- The old singleton is retained for migration history and is no longer exposed.
revoke all on public.kc_settings from authenticated, anon, public;


