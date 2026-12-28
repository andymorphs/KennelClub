alter table public.kc_dogs add constraint kc_dogs_photo_size check (octet_length(photo) <= 700000);
alter table public.kc_dogs add constraint kc_dogs_photo_format check (
  photo in ('','buddy','luna','maple','charlie') or
  photo ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$'
);
alter table public.kc_dogs add constraint kc_dogs_notes_size check (char_length(notes) <= 1000);
alter table public.kc_settings add constraint kc_settings_name_size check (char_length(name) between 1 and 80);
create or replace function kennelclub_private.customer_email() returns text
language sql stable security definer set search_path = ''
as $$ select c.email from kennelclub_private.customers c join auth.users u on u.id=c.user_id
  where c.user_id=(select auth.uid()) and u.email_confirmed_at is not null and lower(u.email)=c.email $$;
