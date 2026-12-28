-- KennelClub uses its own prefixed tables and a private authorization schema.
create schema if not exists kennelclub_private;
revoke all on schema kennelclub_private from public, anon;
grant usage on schema kennelclub_private to authenticated;

create table kennelclub_private.staff (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table kennelclub_private.customers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique check (email = lower(email))
);
create table kennelclub_private.invites (
  token uuid primary key default gen_random_uuid(),
  email text not null unique,
  expires_at timestamptz not null
);
alter table kennelclub_private.staff enable row level security;
alter table kennelclub_private.customers enable row level security;
alter table kennelclub_private.invites enable row level security;
revoke all on all tables in schema kennelclub_private from public, anon, authenticated;

-- These narrowly scoped functions read private membership records.
create function kennelclub_private.is_staff() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists(select 1 from kennelclub_private.staff where user_id = (select auth.uid())) $$;
create function kennelclub_private.customer_email() returns text
language sql stable security definer set search_path = ''
as $$ select email from kennelclub_private.customers where user_id = (select auth.uid()) $$;
revoke all on function kennelclub_private.is_staff(), kennelclub_private.customer_email() from public, anon;
grant execute on function kennelclub_private.is_staff(), kennelclub_private.customer_email() to authenticated;

create table public.kc_dogs (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  breed text not null check (char_length(breed) between 1 and 80),
  owner text not null check (char_length(owner) between 1 and 80),
  owner_email text not null check (owner_email = lower(owner_email)),
  kennel text not null default '',
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  status text not null check (status in ('Booked','In care','Checked out')),
  notes text not null default '',
  photo text not null default ''
);
create index kc_dogs_owner_email_idx on public.kc_dogs(owner_email);
create table public.kc_logs (
  id uuid primary key default gen_random_uuid(),
  dog_id uuid not null references public.kc_dogs(id) on delete cascade,
  type text not null check (type in ('Meal','Walk','Care note','Medication','Playtime','Check-in','Check-out')),
  note text not null check (char_length(note) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index kc_logs_dog_time_idx on public.kc_logs(dog_id, created_at desc);
create table public.kc_settings (
  id boolean primary key default true check (id),
  name text not null default 'My Kennel'
);
insert into public.kc_settings(id,name) values (true,'My Kennel');
alter table public.kc_dogs enable row level security;
alter table public.kc_logs enable row level security;
alter table public.kc_settings enable row level security;
revoke all on public.kc_dogs, public.kc_logs, public.kc_settings from public, anon, authenticated;
grant select, insert, update on public.kc_dogs to authenticated;
grant select, insert on public.kc_logs to authenticated;
grant select, update on public.kc_settings to authenticated;
create policy kc_dogs_read on public.kc_dogs for select to authenticated
  using ((select kennelclub_private.is_staff()) or owner_email = (select kennelclub_private.customer_email()));
create policy kc_dogs_insert on public.kc_dogs for insert to authenticated
  with check ((select kennelclub_private.is_staff()));
create policy kc_dogs_update on public.kc_dogs for update to authenticated
  using ((select kennelclub_private.is_staff())) with check ((select kennelclub_private.is_staff()));
create policy kc_logs_read on public.kc_logs for select to authenticated
  using ((select kennelclub_private.is_staff()) or exists (
    select 1 from public.kc_dogs d where d.id = dog_id and d.owner_email = (select kennelclub_private.customer_email())
  ));
create policy kc_logs_insert on public.kc_logs for insert to authenticated
  with check ((select kennelclub_private.is_staff()));
create policy kc_settings_read on public.kc_settings for select to authenticated
  using ((select kennelclub_private.is_staff()) or (select kennelclub_private.customer_email()) is not null);
create policy kc_settings_update on public.kc_settings for update to authenticated
  using ((select kennelclub_private.is_staff())) with check ((select kennelclub_private.is_staff()));

create function public.kc_my_role() returns text
language sql stable security definer set search_path = ''
as $$ select case when kennelclub_private.is_staff() then 'staff'
  when kennelclub_private.customer_email() is not null then 'owner' else null end $$;

create function public.kc_create_invite(p_email text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare e text := lower(trim(p_email)); t uuid;
begin
  if not kennelclub_private.is_staff() then raise exception 'Staff access required'; end if;
  if not exists(select 1 from public.kc_dogs where owner_email=e) then raise exception 'Owner not found'; end if;
  if exists(select 1 from kennelclub_private.customers where email=e) then raise exception 'Owner already registered'; end if;
  delete from kennelclub_private.invites where email=e;
  insert into kennelclub_private.invites(email,expires_at) values(e,now()+interval '48 hours') returning token into t;
  return t;
end $$;
create function public.kc_accept_invite(p_token uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare e text; invited text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in required'; end if;
  select lower(email) into e from auth.users where id=(select auth.uid()) and email_confirmed_at is not null;
  if e is null then raise exception 'Verified email required'; end if;
  select email into invited from kennelclub_private.invites where token=p_token and expires_at>now() for update;
  if invited is null or invited<>e then raise exception 'Invalid invitation for this account'; end if;
  insert into kennelclub_private.customers(user_id,email) values((select auth.uid()),e)
    on conflict (user_id) do update set email=excluded.email;
  delete from kennelclub_private.invites where token=p_token;
end $$;
revoke all on function public.kc_my_role(), public.kc_create_invite(text), public.kc_accept_invite(uuid) from public, anon;
grant execute on function public.kc_my_role(), public.kc_create_invite(text), public.kc_accept_invite(uuid) to authenticated;

-- Change the stay and write its audit entry in one transaction.
create function public.kc_change_status(p_id uuid, p_today date) returns void
language plpgsql security invoker set search_path = ''
as $$
declare d public.kc_dogs%rowtype; next_status text;
begin
  if not kennelclub_private.is_staff() then raise exception 'Staff access required'; end if;
  select * into d from public.kc_dogs where id=p_id for update;
  if not found or d.status not in ('Booked','In care') then raise exception 'Invalid stay'; end if;
  next_status := case when d.status='Booked' then 'In care' else 'Checked out' end;
  update public.kc_dogs set status=next_status,
    start_date=case when next_status='In care' then p_today else start_date end,
    end_date=case when next_status='Checked out' then p_today else greatest(end_date,p_today) end
    where id=p_id;
  insert into public.kc_logs(dog_id,type,note) values
    (p_id,case when next_status='In care' then 'Check-in' else 'Check-out' end,
    case when next_status='In care' then 'Checked in to ' || coalesce(nullif(d.kennel,''),'the kennel') || '.' else 'Checked out of the kennel.' end);
end $$;
revoke all on function public.kc_change_status(uuid,date) from public, anon;
grant execute on function public.kc_change_status(uuid,date) to authenticated;
