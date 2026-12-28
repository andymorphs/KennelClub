create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Only the server can read signing material or dispatch credentials.
create table public.kc_push_config (
  id integer primary key check(id=1), public_key text, private_key text,
  dispatch_token text not null default (gen_random_uuid()::text||gen_random_uuid()::text)
);
insert into public.kc_push_config(id) values(1);
alter table public.kc_push_config enable row level security;
revoke all on public.kc_push_config from public, anon, authenticated;
grant select,update on public.kc_push_config to service_role;

create table public.kc_push_devices (
  endpoint text primary key check(char_length(endpoint)<=2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  p256dh text not null, auth_key text not null, updated_at timestamptz not null default now()
);
create index kc_push_devices_user_idx on public.kc_push_devices(user_id);
alter table public.kc_push_devices enable row level security;
revoke all on public.kc_push_devices from public, anon, authenticated;
grant select,insert,update,delete on public.kc_push_devices to service_role;
create function kennelclub_private.register_push_device(p_endpoint text,p_p256dh text,p_auth text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid:=(select auth.uid());
begin
  if u is null or (not kennelclub_private.is_staff() and kennelclub_private.customer_email() is null) then
    raise exception 'Verified sign in required'; end if;
  if p_endpoint is null or char_length(p_endpoint)>2048 or p_endpoint !~
    '^https://(fcm[.]googleapis[.]com|android[.]googleapis[.]com|([a-z0-9-]+[.])*push[.]services[.]mozilla[.]com|([a-z0-9-]+[.])*push[.]apple[.]com|([a-z0-9-]+[.])*notify[.]windows[.]com)(/|$)'
    or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$'
    or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{16,40}$' then
    raise exception 'Unsupported push subscription'; end if;
  insert into public.kc_push_devices(endpoint,user_id,p256dh,auth_key)
    values(p_endpoint,u,p_p256dh,p_auth)
    on conflict(endpoint) do update set user_id=u,p256dh=excluded.p256dh,auth_key=excluded.auth_key,updated_at=now();
end $$;
create function kennelclub_private.unregister_push_device(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from public.kc_push_devices where endpoint=p_endpoint and user_id=(select auth.uid())
$$;
create function public.kc_register_push_device(p_endpoint text,p_p256dh text,p_auth text) returns void
language sql security invoker set search_path = '' as $$
  select kennelclub_private.register_push_device(p_endpoint,p_p256dh,p_auth)
$$;
create function public.kc_unregister_push_device(p_endpoint text) returns void
language sql security invoker set search_path = '' as $$ select kennelclub_private.unregister_push_device(p_endpoint) $$;
revoke all on function kennelclub_private.register_push_device(text,text,text),
  kennelclub_private.unregister_push_device(text),public.kc_register_push_device(text,text,text),
  public.kc_unregister_push_device(text) from public, anon;
grant execute on function kennelclub_private.register_push_device(text,text,text),
  kennelclub_private.unregister_push_device(text),public.kc_register_push_device(text,text,text),
  public.kc_unregister_push_device(text) to authenticated;

create table public.kc_notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  dog_id uuid not null references public.kc_dogs(id) on delete cascade,
  log_id uuid not null references public.kc_logs(id) on delete cascade,
  dog_name text not null, kind text not null,
  created_at timestamptz not null default now(), read_at timestamptz,
  unique(user_id,log_id)
);
create index kc_notifications_user_idx on public.kc_notifications(user_id,created_at desc);
alter table public.kc_notifications enable row level security;
revoke all on public.kc_notifications from public, anon, authenticated;
grant select,update(read_at) on public.kc_notifications to authenticated;
grant select on public.kc_notifications to service_role;
create policy kc_notifications_read on public.kc_notifications for select to authenticated
  using (user_id=(select auth.uid()) and kennelclub_private.is_dog_owner(dog_id)
    and not (select kennelclub_private.is_staff()));
create policy kc_notifications_update on public.kc_notifications for update to authenticated
  using (user_id=(select auth.uid()) and kennelclub_private.is_dog_owner(dog_id)
    and not (select kennelclub_private.is_staff()))
  with check (user_id=(select auth.uid()) and kennelclub_private.is_dog_owner(dog_id)
    and not (select kennelclub_private.is_staff()));

create table public.kc_push_jobs (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.kc_notifications(id) on delete cascade,
  endpoint text not null references public.kc_push_devices(endpoint) on delete cascade,
  attempts integer not null default 0, next_attempt timestamptz not null default now(),
  unique(notification_id,endpoint)
);
create index kc_push_jobs_due_idx on public.kc_push_jobs(next_attempt);
alter table public.kc_push_jobs enable row level security;
revoke all on public.kc_push_jobs from public, anon, authenticated;
grant select,insert,update,delete on public.kc_push_jobs to service_role;

create function kennelclub_private.kick_push() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists(select 1 from public.kc_push_jobs where next_attempt<=now()) then
    perform net.http_post(
      url:='https://bvzcyirkxgirridoyblr.supabase.co/functions/v1/kc-care-push',
      headers:=jsonb_build_object('Content-Type','application/json','x-kc-dispatch-token',
        (select dispatch_token from public.kc_push_config where id=1)),
      body:='{"action":"dispatch"}'::jsonb,timeout_milliseconds:=15000);
  end if;
exception when others then
  -- Care updates must still save if the network is temporarily unavailable.
  raise warning 'KennelClub push dispatch could not be queued';
end $$;
create function kennelclub_private.notify_care_update() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record; n uuid;
begin
  for r in select o.user_id,d.name from kennelclub_private.dog_owners o
    join public.kc_dogs d on d.id=o.dog_id
    where d.id=new.dog_id and d.kennel_linked and d.kennel_id=new.kennel_id
  loop
    insert into public.kc_notifications(user_id,dog_id,log_id,dog_name,kind)
      values(r.user_id,new.dog_id,new.id,r.name,new.type)
      on conflict(user_id,log_id) do nothing returning id into n;
    if n is not null then
      insert into public.kc_push_jobs(notification_id,endpoint)
        select n,endpoint from public.kc_push_devices where user_id=r.user_id on conflict do nothing;
    end if;
  end loop;
  perform kennelclub_private.kick_push();
  return new;
end $$;
revoke all on function kennelclub_private.kick_push(),kennelclub_private.notify_care_update() from public,anon,authenticated;
create trigger kc_notify_care_update after insert on public.kc_logs
  for each row execute function kennelclub_private.notify_care_update();

-- Lease jobs atomically. Expired or reassigned subscriptions are never sent to.
create function public.kc_claim_push_jobs()
returns table(id uuid,endpoint text,p256dh text,auth_key text,attempts integer)
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.kc_push_jobs j where j.attempts>=5 or not exists(
    select 1 from public.kc_notifications n join public.kc_push_devices d on d.endpoint=j.endpoint and d.user_id=n.user_id
      join kennelclub_private.dog_owners o on o.dog_id=n.dog_id and o.user_id=n.user_id
    where n.id=j.notification_id);
  return query with due as (
    select j.id from public.kc_push_jobs j where j.next_attempt<=now()
    order by j.next_attempt for update skip locked limit 30
  ), leased as (
    update public.kc_push_jobs j set attempts=j.attempts+1,next_attempt=now()+interval '2 minutes'
    from due where j.id=due.id returning j.id,j.endpoint,j.attempts
  )
  select l.id,l.endpoint,d.p256dh,d.auth_key,l.attempts from leased l
    join public.kc_push_devices d on d.endpoint=l.endpoint;
end $$;
revoke all on function public.kc_claim_push_jobs() from public,anon,authenticated;
grant execute on function public.kc_claim_push_jobs() to service_role;
select cron.schedule('kennelclub-push-retry','* * * * *','select kennelclub_private.kick_push()');
