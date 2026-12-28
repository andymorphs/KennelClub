-- Staff sessions only receive their assigned kennel's records.
drop policy kc_dogs_read on public.kc_dogs;
create policy kc_dogs_read on public.kc_dogs for select to authenticated using (
  (kennel_linked and kennel_id=(select kennelclub_private.my_kennel_id()))
  or (
    not (select kennelclub_private.is_staff())
    and (
      (owner_user_id=(select auth.uid()) and (select kennelclub_private.customer_email()) is not null)
      or (kennel_linked and owner_user_id is null and owner_email=(select kennelclub_private.customer_email()))
    )
  )
);

