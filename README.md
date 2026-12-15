# ELMS — Employee Leave Management System

Angular front end backed by **Supabase** (PostgreSQL, Auth, Storage and Row Level Security),
with a small Express server that serves the built application.

## Stack
- Client: Angular 22, standalone components, route guards, `@supabase/supabase-js`
- Backend: Supabase (PostgreSQL + Auth + Storage + RLS + PostgreSQL functions)
- Hosting helper: Node.js (Express 5) serving the compiled Angular app from `public/`

## Setup
1. Install dependencies:
   - `npm install`
   - `cd client && npm install`
2. Build the client (outputs to `public/`):
   - `cd client && npm run build`
3. Start the server:
   - `npm start` (from the repo root)

The app runs at `http://localhost:3000`.

## Supabase configuration
The public client configuration lives in
[`client/src/environments/environment.ts`](client/src/environments/environment.ts):

```ts
export const environment = {
  production: false,
  supabaseUrl: 'https://aeubwzwsghejrxecbbxd.supabase.co',
  supabasePublishableKey: 'sb_publishable_thJJI5saxiUEdacz3xmlHQ_J3-4R4Dx',
};
```

Only the **publishable** key is allowed in the client. Never put the secret/service-role
key or the database password in this repository or in browser code. Server-side secrets,
when needed, belong in environment variables.

## Database
Deploy the migration once in the Supabase SQL editor:

- [`supabase/migrations/20261214000000_init.sql`](supabase/migrations/20261214000000_init.sql)

It creates the tables (UUID keys, foreign keys, constraints, indexes and timestamps),
enums, RLS policies, audit triggers, the private `leave-documents` storage bucket and the
secure functions used for submitting, reviewing, cancelling leave and changing credits.
Reference data (Philippine leave types, holidays, settings) is seeded; **no user accounts
or passwords are included**.

See [`supabase/README.md`](supabase/README.md) for the full deployment and
authentication steps.

## Accounts and roles
- No demo accounts are shipped.
- The administrator is invited from the Supabase dashboard and promoted with a SQL statement
  (documented in `supabase/README.md`). The password is chosen by the administrator through
  the Supabase invite/reset flow and is never hardcoded.
- Employees register themselves with a real email address, verify the OTP sent by Supabase,
  and are created as **pending employees**. An administrator must approve them.
- Roles: `employee`, `manager`, `admin`. Public registration can never grant manager or
  administrator privileges.

## Modules
- Employee dashboard, profile, leave application, balances, history, calendar and notifications.
- Manager dashboard, pending requests, approve/reject, team calendar and monitoring.
- Administrator dashboard, employee/manager management, departments, leave types, credits,
  reports, audit logs, security overview and system settings.
- Approvals, printable leave application forms, CSV exports and payroll.

## Security (CIA triad)
- **Confidentiality** – RLS on every protected table, role-based policies, Supabase Auth,
  private document storage, restricted employee records.
- **Integrity** – server-side validation in PostgreSQL functions, constraints, foreign keys,
  guarded role/status changes, approval history, audit triggers and protected balance updates.
- **Availability** – Supabase managed backups, error handling, session refresh, duplicate and
  overlap prevention, loading states and clear error messages.

## Notes
- The frontend talks directly to Supabase; the Express server serves the compiled client.
  The original local SQLite API under `src/` is kept for reference but is no longer used
  by the Angular application.
- Sessions are handled by Supabase Auth (persisted and refreshed automatically).
- The UI uses the professional warm-white / muted-green palette defined in
  `client/src/styles/base.css`.
