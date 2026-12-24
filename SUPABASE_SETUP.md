# Firebase + Supabase setup

## Target Firebase project

The academy website now targets the independent Firebase project **`ihsan-abu-ajwa`**. The previous project `mohamed-atya` is not used by this branch.

The Firebase Web configuration is in `firebase-config.js`. It contains public client configuration only.

## 1. Enable Firebase Authentication

1. Open Firebase Console for project `ihsan-abu-ajwa`.
2. Go to Authentication → Sign-in method.
3. Enable **Email/Password**.
4. Go to Authentication → Users and create the administrator account, or use an existing account in this same Firebase project.
5. Copy that user's **UID** from the Users page.

If the admin email/password account exists only in `mohamed-atya`, it must be created separately in `ihsan-abu-ajwa`. Firebase users do not automatically transfer between projects.

## 2. Grant the administrator role in Firestore

1. Open Firestore Database in project `ihsan-abu-ajwa`.
2. Create a collection named `admins` if it does not exist.
3. Create a document whose **Document ID is exactly the administrator's Firebase Authentication UID**.
4. Add a field such as `role` with string value `admin`.

The current dashboard checks for `admins/{uid}`. Do not create this document using browser code; create it from the Firebase Console as the project owner.

## 3. Vercel environment variables

Set the following for Preview and Production in the Vercel project:

- `FIREBASE_PROJECT_ID=ihsan-abu-ajwa`
- `SUPABASE_URL`: Supabase project URL.
- `SUPABASE_PUBLISHABLE_KEY`: Supabase publishable key (or use `SUPABASE_ANON_KEY`).
- `SUPABASE_SECRET_KEY`: secret key used only by server-side Storage API routes. Never expose it to browser code.

Redeploy the Vercel project after changing environment variables.

## 4. Supabase setup

1. In Supabase Project Settings, configure Firebase as a Third-Party Auth provider using Firebase project ID `ihsan-abu-ajwa`.
2. Run `supabase/schema.sql` in the Supabase SQL Editor.
3. Create private Storage buckets named `payment-receipts` and `Lesson-files`.
4. Add the trusted administrator's Firebase UID to `public.admins` from the SQL Editor only:
   ```sql
   insert into public.admins (firebase_uid) values ('FIREBASE_ADMIN_UID')
   on conflict (firebase_uid) do nothing;
   ```

## 5. Current migration boundary

This branch connects Firebase Authentication and the existing Firestore-backed dashboard to `ihsan-abu-ajwa`, and keeps Supabase Storage API routes configured for that Firebase project. The existing Firestore collections used by the dashboard are still required: `admins`, `courses`, `lessonsPublic`, `lessonsPrivate`, `settings`, `paymentRequests`, and `entitlements`.

The Supabase schema/client foundation is present, but the dashboard's data workflows have not yet been migrated from Firestore to Supabase. Do not delete or disable Firestore until that migration is implemented and tested.

## 6. Security checks

- Never commit Supabase secret/service-role keys or Firebase service-account JSON.
- Never allow browser users to create or update their own admin or entitlement records.
- Keep receipt and lesson-file buckets private; serve short-lived signed URLs only after server-side authorization.
- Test with an ordinary student and a separate administrator account before enabling production writes.
