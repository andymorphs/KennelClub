# KennelClub

Kennel management for staff and dog owners. The static site is deployed with GitHub Pages and uses Supabase Auth and Postgres.

## Access model

- Kennel staff manage dogs, stays, care updates, settings and customer invitations.
- Customers see only the dogs linked to their verified account and those dogs’ care updates.
- Postgres row-level security enforces access. The browser cannot grant itself a staff role.
- This installation serves one kennel. Multi-kennel tenancy would require additional membership and tenant policies.

## Local preview

Use Node.js 22 or later.

    npm ci
    npm run build
    npm start

Open http://127.0.0.1:3000. The app connects to the configured Supabase project.

## Staff setup

1. In the Supabase dashboard, create or invite the intended staff user under Authentication → Users. Use a verified email and let the user set their password.
2. In the SQL editor, grant that specific verified user staff access. Replace the example email before running:

       insert into kennelclub_private.staff (user_id)
       select id from auth.users
       where lower(email) = 'replace-with-staff-email@example.com'
         and email_confirmed_at is not null
       on conflict do nothing;

   Check that the statement inserted one row. Existing Auth users are not automatically granted staff access.
3. Sign in, add a dog with the customer’s email, then create an invitation under Customers. Share the private invitation link with that customer. It expires after 48 hours.
4. Customers open the link, create or sign into their account, and verify their email. The invitation links the verified account to its dogs.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` builds and deploys on pushes to main. In repository Settings → Pages, choose **GitHub Actions** as the source. Pages availability for private repositories depends on the GitHub plan.

In Supabase Authentication → URL Configuration, set the Site URL to the deployed Pages URL and allow its callback URL including the invitation query string. For this repository the base URL is https://andymorphs.github.io/KennelClub/ . Configure a narrowly scoped redirect allowlist for that path. Add the local preview URL if needed. Keep email confirmation enabled and configure a production SMTP provider for reliable invitation and verification emails.

## Database

The SQL migrations in `supabase/migrations` create only KennelClub-prefixed tables and a private authorization schema. They have been applied to the selected Supabase project. Review migration history before applying them to another project. Staff membership is administered through the SQL editor.

The client uses a publishable Supabase key. Never commit a service-role key, database password, or personal access token. Dog photos are resized and stored in protected rows. For larger deployments, use a private Supabase Storage bucket with matching access policies.

Before production use, verify staff and customer access with separate test accounts, configure Auth rate limits and email delivery, and review backup and retention settings.
