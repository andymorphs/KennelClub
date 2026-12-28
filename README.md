# KennelClub

## Installing the app

Select **Add to Home Screen** in the header or footer. Browsers that support a native install prompt will show it. Other browsers show device-specific instructions. On iPhone and iPad, open KennelClub in Safari and use **Share → Add to Home Screen**. The button is hidden when running as an installed app.

## Care notifications

Dog owners see a notification bell for new kennel care updates. Open the bell and select **Enable push** to opt in on that device. On iPhone or iPad, use Safari's **Share → Add to Home Screen**, open KennelClub from the Home Screen, then enable push. Android and desktop browsers can use their browser's install option where available.

The service worker displays a generic lock-screen message. Care details remain in the signed-in app. Supabase queues delivery to linked owners' registered devices, retries temporary failures, and removes expired subscriptions. The VAPID signing key is generated and stored server-side.

## Owner control and records

Open a dog in **My dogs** to add photos from a camera or device and record vaccinations, including the date given, next due date, vet or clinic, notes and an optional PDF or image. Linked owners can manage these records. The current kennel can view them while the dog is attached.

The primary owner can choose **Remove from kennel** or **Move kennels**. Moving removes the current kennel's access and generates a one-time code for the new kennel to enter under **Attach with code**. Owner records and previous care history remain available to the owners. The receiving kennel cannot see the previous kennel's care updates.

A kennel management site for staff and dog owners. GitHub Pages hosts the static site, and Supabase provides authentication and Postgres.

## Customer workflow

1. Select **Create a customer account** on the sign-in screen, then confirm the email address.
2. Open **My dogs** and select **Add my dog**. The profile is private.
3. Open the dog and select **Generate share code**. Give the code to the kennel.
4. Kennel staff sign in, open **Dogs** or **Customers**, select **Attach with code**, and enter it.
5. The dog appears in that kennel's workspace. Staff can edit the record, assign stay dates and a kennel number, and add care updates. The owner can see the linked profile and updates.

Codes expire after seven days and work once. In **Manage owners**, enter the owner's email and select **Email code** to send it through Resend. **Generate code to copy** remains available for manual sharing. Generating a new code replaces the previous one. Each profile can currently be attached to one kennel.

### Resend setup

In the KennelClub Supabase project's Edge Function secrets, set `KENNELCLUB_RESEND_API_KEY` to a Resend API key with sending permission and `KENNELCLUB_FROM_EMAIL` to a sender such as `KennelClub <codes@your-verified-domain.com>`. The sender domain must be verified in Resend. Keep the API key in Supabase secrets and out of the repository and browser code. The `send-owner-code` Edge Function sends owner sharing codes after checking the signed-in caller's access. Supabase Auth confirmation and password-reset emails use the project's separate Auth email configuration.

## Multiple owners per dog

Staff can open a dog profile and select **Manage owners**. Enter each owner's email and generate a separate code. The owner signs in with that verified email and selects **Enter sharing code**. Codes expire after seven days and work once.

The primary owner can also use **Manage owners** to invite a co-owner, including for a private dog. Each linked owner can view the dog's profile and care updates. Staff can remove owner access, and the primary owner can remove co-owners. If staff remove the primary owner, the earliest remaining owner becomes primary.

## Care updates with photos and videos

Kennel staff select **Add update** in Care log or **Care update** on a dog profile. They choose the update type, enter a message and optionally attach photos or videos. Customers see the message and attachments together under **Kennel updates**.

Staff can use **Edit** or **Delete** on a care update. Editing supports changing the message or type, adding files and removing selected attachments. Deleting asks for confirmation and removes the update and its attached files.

The private Supabase Storage bucket accepts JPEG, PNG, WebP, MP4, MOV and WebM files up to 50 MB each. Videos use resumable uploads. Playback of MOV files depends on the browser and codec. Signed viewing links expire after one hour and are refreshed when the page is reopened.

## Access model

- Staff see records belonging to their assigned kennel.
- Customers see their own profiles and associated care updates.
- Unshared customer profiles are invisible to staff. Postgres row-level security and checked functions enforce these boundaries.
- Customers cannot grant themselves staff access. Staff membership is managed by an administrator.

## Local preview

Use Node.js 22 or later.

    npm ci
    npm run build
    npm start

Open http://127.0.0.1:3000. The app connects to the configured Supabase project.

## Set up staff

Create or invite the intended staff user in Supabase Authentication and ensure their email is verified. To assign them to the original kennel, run the following in the SQL editor after replacing the example email.

    insert into kennelclub_private.staff (user_id)
    select id from auth.users
    where lower(email) = 'replace-with-staff-email@example.com'
      and email_confirmed_at is not null
    on conflict (user_id) do nothing;

To onboard another kennel, create a row in kennelclub_private.kennels and assign verified staff to its ID. Replace the placeholders before running.

    insert into kennelclub_private.kennels (name) values ('New kennel');

    insert into kennelclub_private.staff (user_id, kennel_id)
    select u.id, k.id from auth.users u
    cross join kennelclub_private.kennels k
    where lower(u.email) = 'staff@example.com'
      and u.email_confirmed_at is not null
      and k.id = 'replace-with-kennel-uuid'::uuid
    on conflict (user_id) do nothing;

Each staff account belongs to one kennel. Check that the intended membership row was inserted. Existing staff can be reassigned by an administrator in SQL.

## GitHub Pages

The workflow in .github/workflows/pages.yml builds and deploys on pushes to main. Set the repository Pages source to **GitHub Actions**.

The Pages callback https://andymorphs.github.io/KennelClub/ is in the Supabase Auth redirect allowlist. Add the local preview URL separately if needed. Email confirmation uses the Supabase browser session flow. For older invitation links, reopen the invitation in the browser where you sign in if it was lost. Keep email confirmation enabled and configure a production SMTP provider for reliable delivery.

## Database and security

The migrations in supabase/migrations have been applied to the selected Supabase project. Review them before applying to another project. Existing records were assigned to the original kennel during the isolation migration.

The client uses a publishable Supabase key. Never commit a service-role key, database password, or personal access token. Photos are resized and stored in protected rows. For larger deployments, use private Supabase Storage with matching access policies.

Before production use, verify the complete email and login experience with separate test accounts, configure Auth rate limits and email delivery, and review backup and retention settings.


