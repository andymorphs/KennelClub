-- Limit email sends per authenticated account. The existing code creator checks
-- kennel membership or primary ownership before issuing a code.
create table kennelclub_private.code_email_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  sends integer not null check (sends > 0)
);
alter table kennelclub_private.code_email_limits enable row level security;
revoke all on kennelclub_private.code_email_limits from public, anon, authenticated;

create function kennelclub_private.create_emailed_owner_code(p_dog uuid, p_email text)
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := (select auth.uid()); n integer; code text;
begin
  if u is null then raise exception 'Sign in required'; end if;
  code := kennelclub_private.kc_create_owner_code(p_dog, p_email);
  insert into kennelclub_private.code_email_limits(user_id, window_start, sends)
    values (u, now(), 1)
  on conflict (user_id) do update set
    sends = case when kennelclub_private.code_email_limits.window_start < now() - interval '15 minutes'
      then 1 else kennelclub_private.code_email_limits.sends + 1 end,
    window_start = case when kennelclub_private.code_email_limits.window_start < now() - interval '15 minutes'
      then now() else kennelclub_private.code_email_limits.window_start end
  returning sends into n;
  if n > 10 then raise exception 'Email limit reached. Try again in 15 minutes.'; end if;
  return code;
end $$;
create function public.kc_create_emailed_owner_code(p_dog uuid, p_email text)
returns text language sql security invoker set search_path = '' as $$
  select kennelclub_private.create_emailed_owner_code(p_dog, p_email)
$$;
revoke all on function kennelclub_private.create_emailed_owner_code(uuid,text),
  public.kc_create_emailed_owner_code(uuid,text) from public, anon;
grant execute on function kennelclub_private.create_emailed_owner_code(uuid,text),
  public.kc_create_emailed_owner_code(uuid,text) to authenticated;
