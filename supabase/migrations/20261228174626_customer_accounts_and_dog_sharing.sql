-- Customer-owned profiles remain private until a kennel redeems a one-time code.
alter table public.kc_dogs
  add column owner_user_id uuid references auth.users(id) on delete set null,
  add column kennel_linked boolean not null default true;
create index kc_dogs_owner_user_idx on public.kc_dogs(owner_user_id);

create table kennelclub_private.share_codes (
  code_hash text primary key,
  dog_id uuid not null unique references public.kc_dogs(id) on delete cascade,
  expires_at timestamptz not null
);
create table kennelclub_private.share_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null
);
alter table kennelclub_private.share_codes enable row level security;
alter table kennelclub_private.share_attempts enable row level security;
revoke all on kennelclub_private.share_codes, kennelclub_private.share_attempts from public, anon, authenticated;

drop policy kc_dogs_read on public.kc_dogs;
drop policy kc_dogs_insert on public.kc_dogs;
drop policy kc_dogs_update on public.kc_dogs;
create policy kc_dogs_read on public.kc_dogs for select to authenticated using (
  ((select kennelclub_private.is_staff()) and kennel_linked)
  or (owner_user_id = (select auth.uid()) and (select kennelclub_private.customer_email()) is not null)
  or (kennel_linked and owner_user_id is null and owner_email = (select kennelclub_private.customer_email()))
);
create policy kc_dogs_insert on public.kc_dogs for insert to authenticated
  with check ((select kennelclub_private.is_staff()) and kennel_linked);
create policy kc_dogs_update on public.kc_dogs for update to authenticated
  using ((select kennelclub_private.is_staff()) and kennel_linked)
  with check ((select kennelclub_private.is_staff()) and kennel_linked);

drop policy kc_logs_read on public.kc_logs;
drop policy kc_logs_insert on public.kc_logs;
create policy kc_logs_read on public.kc_logs for select to authenticated using (
  exists(select 1 from public.kc_dogs d where d.id = dog_id)
);
create policy kc_logs_insert on public.kc_logs for insert to authenticated with check (
  (select kennelclub_private.is_staff()) and exists(
    select 1 from public.kc_dogs d where d.id = dog_id and d.kennel_linked
  )
);

create function kennelclub_private.kc_register_customer() returns void
language plpgsql security definer set search_path = '' as $$
declare e text; u uuid := (select auth.uid());
begin
  if u is null then raise exception 'Sign in required'; end if;
  select lower(email) into e from auth.users where id=u and email_confirmed_at is not null;
  if e is null then raise exception 'Verify your email first'; end if;
  if kennelclub_private.is_staff() then raise exception 'Staff accounts already have access'; end if;
  insert into kennelclub_private.customers(user_id,email) values(u,e)
    on conflict (user_id) do nothing;
end $$;

create function kennelclub_private.kc_create_customer_dog(p_name text, p_breed text, p_notes text, p_photo text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e text := kennelclub_private.customer_email(); n text; result uuid;
begin
  if e is null or kennelclub_private.is_staff() then raise exception 'Customer access required'; end if;
  select left(coalesce(nullif(trim(raw_user_meta_data->>'display_name'),''),e),80)
    into n from auth.users where id=(select auth.uid());
  insert into public.kc_dogs(name,breed,owner,owner_email,owner_user_id,kennel_linked,
    start_date,end_date,status,notes,photo)
  values(trim(p_name),trim(p_breed),n,e,(select auth.uid()),false,
    current_date,current_date,'Booked',coalesce(p_notes,''),coalesce(p_photo,''))
  returning id into result;
  return result;
end $$;

create function kennelclub_private.kc_create_share_code(p_dog uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare raw_code text;
begin
  if kennelclub_private.customer_email() is null or kennelclub_private.is_staff() then
    raise exception 'Customer access required';
  end if;
  perform 1 from public.kc_dogs where id=p_dog and owner_user_id=(select auth.uid())
    and not kennel_linked for update;
  if not found then raise exception 'Private dog not found'; end if;
  raw_code := upper(substr(replace(pg_catalog.gen_random_uuid()::text,'-','') ||
    replace(pg_catalog.gen_random_uuid()::text,'-',''),1,20));
  delete from kennelclub_private.share_codes where dog_id=p_dog;
  insert into kennelclub_private.share_codes(code_hash,dog_id,expires_at)
    values(encode(sha256(convert_to(raw_code,'UTF8')),'hex'),p_dog,now()+interval '7 days');
  return substr(raw_code,1,5)||'-'||substr(raw_code,6,5)||'-'||substr(raw_code,11,5)||'-'||substr(raw_code,16,5);
end $$;

create function kennelclub_private.kc_attach_dog(p_code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); raw_code text; tries integer; dog uuid;
begin
  if u is null or not kennelclub_private.is_staff() then raise exception 'Staff access required'; end if;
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
  update public.kc_dogs set kennel_linked=true where id=dog and not kennel_linked and owner_user_id is not null;
  if not found then return null; end if;
  delete from kennelclub_private.share_codes where dog_id=dog;
  return dog;
end $$;

-- Expose only invoker wrappers through the Data API.
create function public.kc_register_customer() returns void language sql security invoker set search_path = ''
  as $$ select kennelclub_private.kc_register_customer() $$;
create function public.kc_create_customer_dog(p_name text,p_breed text,p_notes text,p_photo text)
returns uuid language sql security invoker set search_path = ''
  as $$ select kennelclub_private.kc_create_customer_dog(p_name,p_breed,p_notes,p_photo) $$;
create function public.kc_create_share_code(p_dog uuid) returns text language sql security invoker set search_path = ''
  as $$ select kennelclub_private.kc_create_share_code(p_dog) $$;
create function public.kc_attach_dog(p_code text) returns uuid language sql security invoker set search_path = ''
  as $$ select kennelclub_private.kc_attach_dog(p_code) $$;

revoke all on function kennelclub_private.kc_register_customer(),
  kennelclub_private.kc_create_customer_dog(text,text,text,text),
  kennelclub_private.kc_create_share_code(uuid), kennelclub_private.kc_attach_dog(text),
  public.kc_register_customer(), public.kc_create_customer_dog(text,text,text,text),
  public.kc_create_share_code(uuid), public.kc_attach_dog(text) from public, anon;
grant execute on function kennelclub_private.kc_register_customer(),
  kennelclub_private.kc_create_customer_dog(text,text,text,text),
  kennelclub_private.kc_create_share_code(uuid), kennelclub_private.kc_attach_dog(text),
  public.kc_register_customer(), public.kc_create_customer_dog(text,text,text,text),
  public.kc_create_share_code(uuid), public.kc_attach_dog(text) to authenticated;

