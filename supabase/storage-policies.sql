-- MornAI Supabase Storage policy source of truth.
-- Firebase project: themorn-ai
-- Bucket: startup-brand-assets
--
-- Firebase ID tokens without a custom "role" claim are evaluated as "anon".
-- The existing INSERT/SELECT/DELETE permissive policies grant only the
-- owner-folder operations. This restrictive guard prevents any later
-- permissive policy from widening access across Firebase projects or UIDs.

drop policy if exists "MornAI Firebase ownership guard" on storage.objects;

create policy "MornAI Firebase ownership guard"
on storage.objects
as restrictive
for all
to anon, authenticated
using (
  bucket_id <> 'startup-brand-assets'
  or (
    (select auth.jwt() ->> 'iss') = 'https://securetoken.google.com/themorn-ai'
    and (select auth.jwt() ->> 'aud') = 'themorn-ai'
    and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  )
)
with check (
  bucket_id <> 'startup-brand-assets'
  or (
    (select auth.jwt() ->> 'iss') = 'https://securetoken.google.com/themorn-ai'
    and (select auth.jwt() ->> 'aud') = 'themorn-ai'
    and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  )
);
