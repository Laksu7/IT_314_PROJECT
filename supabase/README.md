# Supabase setup

Project URL: `https://aeubwzwsghejrxecbbxd.supabase.co`

The publishable key is safe to ship in the Angular client. The **secret** key and the
database password must never be committed or sent to the browser.

## 1. Deploy the database

1. Open the Supabase dashboard for this project.
2. Go to **SQL Editor → New query**.
3. Paste the contents of [`migrations/20261214000000_init.sql`](migrations/20261214000000_init.sql) and run it.

This creates the tables, enums, constraints, indexes, triggers, RLS policies, storage
bucket, secure RPC functions and the reference data (Philippine leave types, holidays,
settings). It is idempotent and contains **no user accounts and no passwords**.

## 2. Configure email verification

In **Authentication → Providers → Email**:

- Enable the Email provider.
- Enable **Confirm email**.
- Set **Secure email change** as desired.

In **Authentication → Emails** (or the Email Templates page):

- Customise the **Confirm signup** template so it contains the OTP, for example
  `{{ .Token }}` (6-digit code) or `{{ .ConfirmationURL }}` (link).
- Configure SMTP under **Project Settings → Authentication → SMTP Settings** so
  verification mail is reliably delivered.

The Angular registration flow uses `supabase.auth.signUp`, then
`supabase.auth.verifyOtp({ email, token, type: 'signup' })`, with resend support.
Unconfirmed users get no access because the app checks `email_confirmed_at`
and the `profiles.status` value.

## 3. Create the administrator (never through public sign-up)

1. **Authentication → Users → Invite user** and invite `hajialhakim2@gmail.com`.
2. The invite email lets Al Hakim choose his own password. No password is stored in
   this repository.
3. Back in the **SQL Editor**, run this snippet. It looks the invited user up by
   email, updates only that UUID, and stops if the account does not exist yet:

```sql
do $$
declare v_id uuid;
begin
  select id into v_id
    from public.profiles
   where lower(email) = lower('hajialhakim2@gmail.com');
  if v_id is null then
    raise exception 'No profile found. Invite hajialhakim2@gmail.com first.';
  end if;
  update public.profiles
     set role = 'admin', status = 'active', full_name = 'Al Hakim'
   where id = v_id;
  raise notice 'Promoted administrator %', v_id;
end $$;
```

Public registration always creates a **pending employee** profile
(`handle_new_user` trigger), never an administrator. An administrator must approve
the employee (`status = 'active'`) before leave features are available.

## 4. Storage

The migration creates the private `leave-documents` bucket and policies so an employee
can only upload/read files inside their own folder (`<auth.uid()>/...`), while
administrators can read all leave attachments.

## 5. Client configuration

The public configuration is in `client/src/environments/environment.ts`:

```ts
export const environment = {
  production: false,
  supabaseUrl: 'https://aeubwzwsghejrxecbbxd.supabase.co',
  supabasePublishableKey: 'sb_publishable_...',
};
```

Only the publishable key belongs in the client. The `service_role`/secret key must only
ever live in server-side environment variables.

Also set the **Site URL** and allowed redirect URLs under
**Authentication → URL Configuration** (for example `http://localhost:3000` during
development) so confirmation and password-reset links return to this app.

## 6. What is tested

The migration was executed against a real PostgreSQL engine and the following
behaviours pass:

- New auth users become pending employee profiles.
- Employees see only their own profile; managers see their team; administrators see all.
- Anonymous users cannot read employee records.
- Employees cannot promote themselves or edit protected profile fields.
- Employees cannot insert leave rows directly (RPC only).
- Leave submission validates required documents, advance notice, overlaps and credits.
- Overlapping requests are rejected at the database level.
- Employees cannot approve their own leave; a duplicate decision is rejected.
- Approval records history, notifications and audit entries, and updates balances.
