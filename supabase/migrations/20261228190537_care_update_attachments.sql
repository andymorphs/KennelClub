-- Link private storage objects to the care updates they accompany.
create table public.kc_log_media (
  object_path text primary key,
  log_id uuid not null references public.kc_logs(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index kc_log_media_log_idx on public.kc_log_media(log_id);
alter table public.kc_log_media enable row level security;
revoke all on public.kc_log_media from public, anon, authenticated;
grant select, insert on public.kc_log_media to authenticated;

create policy kc_log_media_read on public.kc_log_media for select to authenticated using (
  exists(select 1 from public.kc_logs l where l.id=log_id)
);
create policy kc_log_media_insert on public.kc_log_media for insert to authenticated with check (
  kennelclub_private.can_manage_dog_media(object_path)
  and exists(select 1 from public.kc_logs l where l.id=log_id
    and l.dog_id::text=split_part(object_path,'/',1))
  and exists(select 1 from storage.objects o where o.bucket_id='kennelclub-media' and o.name=object_path)
);

