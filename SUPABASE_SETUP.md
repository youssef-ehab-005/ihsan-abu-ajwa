# Firebase + Supabase setup

## Target architecture

- Firebase Authentication remains the identity provider and keeps existing student accounts.
- Supabase Postgres becomes the structured-data store for profiles, courses, lessons, payment requests, entitlements, and safe public settings.
- Supabase Storage remains the private file store used by the existing Vercel API routes.
- Vercel serverless routes keep privileged storage keys on the server only.

## 1. Supabase project

1. Create a Supabase project.
2. In Project Settings, configure Firebase as a Third-Party Auth provider using Firebase project ID `mohamed-atya`. Follow the current Supabase dashboard instructions for Firebase Auth; do not paste a service-account private key into the repository.
3. Run `supabase/schema.sql` in the Supabase SQL Editor.
4. Create the private Storage buckets used by the existing API routes: `payment-receipts` and `Lesson-files`. Keep them private.
5. Add the trusted administrator's Firebase UID to `public.admins` from the SQL Editor only:
   ```sql
   insert into public.admins (firebase_uid) values ('FIREBASE_ADMIN_UID')
   on conflict (firebase_uid) do nothing;
   ```

## 2. Vercel environment variables

Set these in the Vercel project for Preview and Production as appropriate:

- `SUPABASE_URL`: Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY`: Supabase publishable key (or use the legacy anon key as `SUPABASE_ANON_KEY`).
- `SUPABASE_SECRET_KEY`: secret key used only by existing server-side Storage API routes. Never prefix it with a public environment-variable prefix and never expose it to browser code.

Redeploy after adding environment variables. The `/api/supabase-config` endpoint exposes only the URL and publishable/anon key.

## 3. Firebase JWT trust

The browser Supabase client obtains a Firebase ID token from the currently signed-in Firebase user and passes it as the Supabase access token. This requires the Firebase third-party auth provider to be configured in Supabase. The SQL policies identify the user using the Firebase JWT `sub` claim.

## 4. Current migration boundary

This branch adds the database schema and authenticated Supabase client foundation. It intentionally does not switch the live course/payment UI or migrate existing Firestore records yet. First configure the Supabase project and environment variables, run the schema, and test a student and admin Firebase account. Then migrate Firestore data and switch each UI workflow in a controlled follow-up.

## 5. Security checks

- Never commit Supabase secret/service-role keys or Firebase service-account JSON.
- Never allow browser users to insert/update their own admin or entitlement records.
- Keep receipt and lesson-file buckets private; serve short-lived signed URLs only after server-side authorization.
- Test RLS with anonymous, student, and admin accounts before enabling production data writes.
