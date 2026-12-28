-- A kennel's customer directory includes contacts without a dog and co-owners.
create table kennelclub_private.kennel_customers (
  kennel_id uuid not null references kennelclub_private.kennels(id) on delete cascade,
  email text not null check (email=lower(trim(email)) and char_length(email)<=254
    and email ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key(kennel_id,email)
);
alter table kennelclub_private.kennel_customers enable row level security;
revoke all on kennelclub_private.kennel_customers from public, anon, authenticated;

-- Backfill existing kennel contacts and every linked owner.
insert into kennelclub_private.kennel_customers(kennel_id,email,name)
select d.kennel_id,lower(trim(d.owner_email)),left(coalesce(nullif(trim(d.owner),''),trim(d.owner_email)),80)
from public.kc_dogs d where d.kennel_linked and d.kennel_id is not null
  and char_length(trim(d.owner_email))<=254 and trim(d.owner_email) ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
on conflict do nothing;
insert into kennelclub_private.kennel_customers(kennel_id,email,name)
select d.kennel_id,c.email,left(coalesce(nullif(trim(u.raw_user_meta_data->>'display_name'),''),c.email),80)
from public.kc_dogs d join kennelclub_private.dog_owners o on o.dog_id=d.id
join kennelclub_private.customers c on c.user_id=o.user_id join auth.users u on u.id=c.user_id
where d.kennel_linked and d.kennel_id is not null
on conflict do nothing;

create function kennelclub_private.remember_customer(k uuid,e text,n text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  e:=lower(trim(e));
  if k is null or e is null or char_length(e)>254 or e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then return; end if;
  insert into kennelclub_private.kennel_customers(kennel_id,email,name)
    values(k,e,left(coalesce(nullif(trim(n),''),e),80)) on conflict do nothing;
end $$;
create function kennelclub_private.sync_directory_dog() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.kennel_linked and new.kennel_id is not null then
    perform kennelclub_private.remember_customer(new.kennel_id,new.owner_email,new.owner);
    for r in select c.email,u.raw_user_meta_data->>'display_name' as name
      from kennelclub_private.dog_owners o join kennelclub_private.customers c on c.user_id=o.user_id
      join auth.users u on u.id=c.user_id where o.dog_id=new.id
    loop perform kennelclub_private.remember_customer(new.kennel_id,r.email,r.name); end loop;
  end if;
  return new;
end $$;
create function kennelclub_private.sync_directory_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k uuid; e text; n text;
begin
  select kennel_id into k from public.kc_dogs where id=new.dog_id and kennel_linked;
  select c.email,u.raw_user_meta_data->>'display_name' into e,n
    from kennelclub_private.customers c join auth.users u on u.id=c.user_id where c.user_id=new.user_id;
  perform kennelclub_private.remember_customer(k,e,n);
  return new;
end $$;
revoke all on function kennelclub_private.remember_customer(uuid,text,text),
  kennelclub_private.sync_directory_dog(),kennelclub_private.sync_directory_owner() from public, anon, authenticated;
create trigger kc_directory_dog after insert or update of kennel_id,kennel_linked,owner_email,owner
  on public.kc_dogs for each row execute function kennelclub_private.sync_directory_dog();
create trigger kc_directory_owner after insert on kennelclub_private.dog_owners
  for each row execute function kennelclub_private.sync_directory_owner();

create function kennelclub_private.add_customer(p_name text,p_email text) returns void
language plpgsql security definer set search_path = '' as $$
declare k uuid:=kennelclub_private.my_kennel_id(); e text:=lower(trim(p_email)); n text:=trim(p_name);
begin
  if k is null then raise exception 'Staff access required'; end if;
  if n is null or char_length(n) not between 1 and 80 or e is null or char_length(e)>254
    or e !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Enter a valid name and email'; end if;
  insert into kennelclub_private.kennel_customers(kennel_id,email,name) values(k,e,n)
    on conflict do nothing;
  if not found then raise exception 'This customer is already in your kennel directory'; end if;
end $$;
create function kennelclub_private.list_customers()
returns table(name text,email text,dogs text[])
language plpgsql stable security definer set search_path = '' as $$
declare k uuid:=kennelclub_private.my_kennel_id();
begin
  if k is null then raise exception 'Staff access required'; end if;
  return query select c.name,c.email,array(
    select d.name from public.kc_dogs d where d.kennel_id=k and d.kennel_linked and
      (lower(trim(d.owner_email))=c.email or exists(
        select 1 from kennelclub_private.dog_owners o join kennelclub_private.customers a on a.user_id=o.user_id
        where o.dog_id=d.id and a.email=c.email)) order by d.name,d.id
  ) from kennelclub_private.kennel_customers c where c.kennel_id=k order by lower(c.name),c.email;
end $$;
create function public.kc_add_customer(p_name text,p_email text) returns void
language sql security invoker set search_path = '' as $$ select kennelclub_private.add_customer(p_name,p_email) $$;
create function public.kc_list_customers() returns table(name text,email text,dogs text[])
language sql stable security invoker set search_path = '' as $$ select * from kennelclub_private.list_customers() $$;
revoke all on function kennelclub_private.add_customer(text,text),kennelclub_private.list_customers(),
  public.kc_add_customer(text,text),public.kc_list_customers() from public, anon;
grant execute on function kennelclub_private.add_customer(text,text),kennelclub_private.list_customers(),
  public.kc_add_customer(text,text),public.kc_list_customers() to authenticated;

-- Invitations are scoped to each kennel, including contacts without dogs.
alter table kennelclub_private.invites drop constraint invites_email_key;
alter table kennelclub_private.invites add unique(kennel_id,email);
create or replace function kennelclub_private.kc_create_invite(p_email text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare e text:=lower(trim(p_email)); t uuid; k uuid:=kennelclub_private.my_kennel_id();
begin
  if k is null then raise exception 'Staff access required'; end if;
  if not exists(select 1 from kennelclub_private.kennel_customers c where c.kennel_id=k and c.email=e) then
    raise exception 'Customer not found in this kennel'; end if;
  insert into kennelclub_private.invites(email,expires_at,kennel_id) values(e,now()+interval '48 hours',k)
    on conflict (kennel_id,email) do update set token=gen_random_uuid(),expires_at=excluded.expires_at
    returning token into t;
  return t;
end $$;
