-- Keep privileged implementations outside the exposed API schema.
alter function public.kc_my_role() set schema kennelclub_private;
alter function public.kc_create_invite(text) set schema kennelclub_private;
alter function public.kc_accept_invite(uuid) set schema kennelclub_private;
revoke all on function kennelclub_private.kc_my_role(),
  kennelclub_private.kc_create_invite(text), kennelclub_private.kc_accept_invite(uuid) from public, anon;
grant execute on function kennelclub_private.kc_my_role(),
  kennelclub_private.kc_create_invite(text), kennelclub_private.kc_accept_invite(uuid) to authenticated;
create function public.kc_my_role() returns text
language sql stable security invoker set search_path = ''
as $$ select kennelclub_private.kc_my_role() $$;
create function public.kc_create_invite(p_email text) returns uuid
language sql security invoker set search_path = ''
as $$ select kennelclub_private.kc_create_invite(p_email) $$;
create function public.kc_accept_invite(p_token uuid) returns void
language sql security invoker set search_path = ''
as $$ select kennelclub_private.kc_accept_invite(p_token) $$;
revoke all on function public.kc_my_role(), public.kc_create_invite(text), public.kc_accept_invite(uuid) from public, anon;
grant execute on function public.kc_my_role(), public.kc_create_invite(text), public.kc_accept_invite(uuid) to authenticated;
