-- ============================================================================
-- ELMS · Employee Leave Management System
-- Supabase / PostgreSQL schema, constraints, RLS and secure functions.
--
-- Run this file once in the Supabase SQL editor (Dashboard -> SQL -> New query).
-- It is idempotent: running it again will not duplicate data.
--
-- After running it:
--   1. Invite the administrator from Authentication -> Users -> Invite user
--      (email: alhakimhaji2@gmail.com).
--   2. Run the "administrator promotion" snippet at the bottom of this file.
--   3. Configure SMTP + email OTP templates in the Supabase dashboard.
-- ============================================================================

-- --------------------------------------------------------------------- types
do $$ begin
  create type public.app_role as enum ('employee', 'manager', 'admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('pending', 'active', 'inactive');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.leave_status as enum ('pending', 'approved', 'rejected', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.payroll_status as enum ('draft', 'finalized', 'paid');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------- tables
create table if not exists public.departments (
  id         uuid primary key default gen_random_uuid(),
  name       text not null unique check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now()
);

create sequence if not exists public.employee_no_seq start 1;

create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  employee_no    text not null unique default ('EMP' || lpad(nextval('public.employee_no_seq')::text, 3, '0')),
  full_name      text not null check (char_length(full_name) between 1 and 80),
  email          text not null unique,
  role           public.app_role not null default 'employee',
  status         public.account_status not null default 'pending',
  department_id  uuid references public.departments (id) on delete set null,
  manager_id     uuid references public.profiles (id) on delete set null,
  position       text,
  gender         text check (gender in ('female', 'male')),
  hire_date      date,
  monthly_salary numeric(12, 2) not null default 0 check (monthly_salary >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz
);

create index if not exists idx_profiles_manager    on public.profiles (manager_id);
create index if not exists idx_profiles_department on public.profiles (department_id);
create index if not exists idx_profiles_role       on public.profiles (role);

create table if not exists public.leave_types (
  id                uuid primary key default gen_random_uuid(),
  name              text not null unique check (char_length(name) between 1 and 60),
  color             text not null default '#356859' check (color ~ '^#[0-9a-fA-F]{6}$'),
  default_days      numeric(6, 2) not null default 0 check (default_days between 0 and 365),
  paid              boolean not null default true,
  requires_document boolean not null default false,
  advance_exempt    boolean not null default false,
  applies_to        text not null default 'all' check (applies_to in ('all', 'female', 'male')),
  active            boolean not null default true,
  created_at        timestamptz not null default now()
);

create table if not exists public.leave_balances (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  leave_type_id uuid not null references public.leave_types (id) on delete cascade,
  year          integer not null check (year between 2000 and 2100),
  entitled_days numeric(6, 2) not null default 0 check (entitled_days between 0 and 365),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz,
  unique (user_id, leave_type_id, year)
);

create index if not exists idx_balances_user on public.leave_balances (user_id, year);

create table if not exists public.leave_applications (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  leave_type_id   uuid not null references public.leave_types (id),
  start_date      date not null,
  end_date        date not null,
  working_days    integer not null check (working_days > 0),
  reason          text not null check (char_length(reason) between 1 and 500),
  attachment_path text,
  attachment_name text,
  status          public.leave_status not null default 'pending',
  submitted_at    timestamptz not null default now(),
  reviewed_by     uuid references public.profiles (id),
  reviewed_at     timestamptz,
  review_comment  text,
  cancelled_at    timestamptz,
  constraint leave_dates_valid check (end_date >= start_date),
  constraint leave_same_year check (extract(year from start_date) = extract(year from end_date))
);

create index if not exists idx_leave_user   on public.leave_applications (user_id, status, start_date desc);
create index if not exists idx_leave_dates  on public.leave_applications (status, start_date, end_date);
create index if not exists idx_leave_type   on public.leave_applications (leave_type_id);
create index if not exists idx_leave_review on public.leave_applications (status, submitted_at);

-- Prevent two pending/approved requests for the same person from overlapping.
create or replace function public.prevent_leave_overlap()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status in ('pending', 'approved') then
    if exists (
      select 1 from public.leave_applications a
       where a.user_id = new.user_id
         and a.id <> new.id
         and a.status in ('pending', 'approved')
         and a.start_date <= new.end_date
         and a.end_date >= new.start_date
    ) then
      raise exception 'These dates overlap an existing leave request.' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_leave_overlap on public.leave_applications;
create trigger trg_leave_overlap
  before insert or update of start_date, end_date, status on public.leave_applications
  for each row execute function public.prevent_leave_overlap();

create table if not exists public.leave_approvals (
  id             uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.leave_applications (id) on delete cascade,
  action         text not null check (action in ('submitted', 'approved', 'rejected', 'cancelled')),
  actor_id       uuid references public.profiles (id),
  comment        text,
  created_at     timestamptz not null default now()
);

create index if not exists idx_approvals_application on public.leave_approvals (application_id, created_at);

create table if not exists public.holidays (
  id         uuid primary key default gen_random_uuid(),
  date       date not null unique,
  name       text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null,
  body       text,
  link       text,
  is_read    boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_notifications_user on public.notifications (user_id, is_read, created_at desc);

create table if not exists public.announcements (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (char_length(title) between 1 and 120),
  body         text,
  published_at date not null default current_date,
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid,
  user_name  text,
  role       text,
  action     text not null,
  entity     text,
  entity_id  text,
  details    text,
  ip         text,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_created on public.audit_logs (created_at desc);
create index if not exists idx_audit_action  on public.audit_logs (action);

create table if not exists public.system_settings (
  key   text primary key,
  value text
);

create table if not exists public.payroll_runs (
  id           uuid primary key default gen_random_uuid(),
  period_start date not null unique,
  period_end   date not null,
  label        text not null,
  pay_date     date,
  status       public.payroll_status not null default 'draft',
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  finalized_at timestamptz,
  paid_at      timestamptz
);

create table if not exists public.payslips (
  id                uuid primary key default gen_random_uuid(),
  run_id            uuid not null references public.payroll_runs (id) on delete cascade,
  user_id           uuid not null references public.profiles (id) on delete cascade,
  monthly_salary    numeric(12, 2) not null default 0,
  working_days      integer not null default 0,
  paid_leave_days   integer not null default 0,
  unpaid_leave_days integer not null default 0,
  daily_rate        numeric(12, 2) not null default 0,
  basic_pay         numeric(12, 2) not null default 0,
  allowances        numeric(12, 2) not null default 0,
  gross_pay         numeric(12, 2) not null default 0,
  leave_deduction   numeric(12, 2) not null default 0,
  other_deductions  numeric(12, 2) not null default 0,
  total_deductions  numeric(12, 2) not null default 0,
  net_pay           numeric(12, 2) not null default 0,
  remarks           text,
  unique (run_id, user_id)
);

create index if not exists idx_payslips_user on public.payslips (user_id);

-- --------------------------------------------------------------- helper funcs
create or replace function public.current_app_role()
returns public.app_role
language sql stable security definer
set search_path = public, pg_temp
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_admin()
returns boolean
language sql stable
as $$ select coalesce(public.current_app_role() = 'admin', false) $$;

create or replace function public.is_manager()
returns boolean
language sql stable
as $$ select coalesce(public.current_app_role() = 'manager', false) $$;

create or replace function public.is_active_user()
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$ select exists (select 1 from public.profiles where id = auth.uid() and status = 'active') $$;

create or replace function public.manages(target uuid)
returns boolean
language sql stable security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = target and p.manager_id = auth.uid()
  )
$$;

-- Working days between two dates: weekdays only, Philippine holidays excluded.
create or replace function public.working_days(p_start date, p_end date)
returns integer
language sql stable
set search_path = public, pg_temp
as $$
  select count(*)::int
    from generate_series(p_start::timestamp, p_end::timestamp, interval '1 day') as d
   where extract(isodow from d) < 6
     and not exists (select 1 from public.holidays h where h.date = d::date)
$$;

-- Entitlement, usage and availability for one employee/type/year.
create or replace function public.leave_balance(p_user uuid, p_type uuid, p_year integer)
returns table (entitled numeric, used numeric, pending numeric, available numeric)
language sql stable security definer
set search_path = public, pg_temp
as $$
  with ent as (
    select coalesce(
      (select entitled_days from public.leave_balances
        where user_id = p_user and leave_type_id = p_type and year = p_year),
      (select default_days from public.leave_types where id = p_type),
      0
    )::numeric as entitled
  ), usage as (
    select
      coalesce(sum(working_days) filter (where status = 'approved'), 0)::numeric as used,
      coalesce(sum(working_days) filter (where status = 'pending'), 0)::numeric as pending
      from public.leave_applications
     where user_id = p_user and leave_type_id = p_type
       and extract(year from start_date) = p_year
       and status in ('approved', 'pending')
  )
  select ent.entitled, usage.used, usage.pending,
         greatest(0, ent.entitled - usage.used - usage.pending)
    from ent, usage
$$;

-- ------------------------------------------------------------------- triggers
-- Every new auth user gets a pending employee profile. Administrators activate it.
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(coalesce(new.email, 'employee'), '@', 1)),
    coalesce(new.email, new.id::text || '@local')
  )
  on conflict (id) do nothing;

  /* Let every active administrator know a new account is waiting for approval. */
  insert into public.notifications (user_id, title, body, link)
  select p.id, 'New employee registration',
         coalesce(new.email, 'A new user') || ' is waiting for administrator approval.',
         '/admin/employees'
    from public.profiles p
   where p.role = 'admin' and p.status = 'active' and p.id <> new.id;

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may update their own contact details but never their role, status,
-- manager, department or salary. Administrators may.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.status is distinct from old.status
       or new.manager_id is distinct from old.manager_id
       or new.department_id is distinct from old.department_id
       or new.monthly_salary is distinct from old.monthly_salary
       or new.email is distinct from old.email
       or new.employee_no is distinct from old.employee_no
       or new.id is distinct from old.id then
      raise exception 'You cannot change protected account fields.' using errcode = '42501';
    end if;
  end if;
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_guard_profile on public.profiles;
create trigger trg_guard_profile
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- The last active administrator can never be demoted or deactivated.
create or replace function public.guard_last_admin()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if old.role = 'admin' and old.status = 'active'
     and (new.role <> 'admin' or new.status <> 'active') then
    if (select count(*) from public.profiles where role = 'admin' and status = 'active') <= 1 then
      raise exception 'The last active administrator cannot be demoted or deactivated.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_last_admin on public.profiles;
create trigger trg_guard_last_admin
  before update on public.profiles
  for each row execute function public.guard_last_admin();

-- Generic audit trail for direct administrator changes.
create or replace function public.audit_row_change()
returns trigger
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_id   text;
  v_name text;
  v_role text;
begin
  v_id := coalesce(to_jsonb(new) ->> 'id', to_jsonb(old) ->> 'id');
  select p.full_name, p.role::text into v_name, v_role from public.profiles p where p.id = auth.uid();
  insert into public.audit_logs (user_id, user_name, role, action, entity, entity_id, details)
  values (
    auth.uid(), coalesce(v_name, 'System'), coalesce(v_role, 'system'),
    tg_table_name || '.' || lower(tg_op), tg_table_name, v_id,
    case when tg_op = 'DELETE' then 'Record deleted.' else 'Record ' || lower(tg_op) || 'd.' end
  );
  return case when tg_op = 'DELETE' then old else new end;
end $$;

drop trigger if exists trg_audit_departments on public.departments;
create trigger trg_audit_departments after insert or update or delete on public.departments
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_leave_types on public.leave_types;
create trigger trg_audit_leave_types after insert or update or delete on public.leave_types
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_holidays on public.holidays;
create trigger trg_audit_holidays after insert or update or delete on public.holidays
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_announcements on public.announcements;
create trigger trg_audit_announcements after insert or update or delete on public.announcements
  for each row execute function public.audit_row_change();

drop trigger if exists trg_audit_profiles on public.profiles;
create trigger trg_audit_profiles after update on public.profiles
  for each row execute function public.audit_row_change();

-- --------------------------------------------------------------- business RPCs
-- Submit a leave application with full server-side validation.
create or replace function public.submit_leave_application(
  p_type uuid,
  p_start date,
  p_end date,
  p_reason text,
  p_attachment_path text default null,
  p_attachment_name text default null
) returns uuid
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_user    public.profiles%rowtype;
  v_type    public.leave_types%rowtype;
  v_days    integer;
  v_year    integer;
  v_balance record;
  v_id      uuid;
  v_min     integer;
  v_reviewer uuid;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  select * into v_user from public.profiles where id = auth.uid();
  if v_user.id is null then
    raise exception 'Profile not found.' using errcode = '42501';
  end if;
  if v_user.status <> 'active' then
    raise exception 'Your account is not active yet. Please wait for administrator approval.' using errcode = '42501';
  end if;
  select * into v_type from public.leave_types where id = p_type and active;
  if v_type.id is null then
    raise exception 'Please choose a valid leave type.' using errcode = '22023';
  end if;
  if v_type.applies_to <> 'all' and v_type.applies_to is distinct from v_user.gender then
    raise exception '% is not available for your account.', v_type.name using errcode = '22023';
  end if;
  if p_end < p_start then
    raise exception 'The end date cannot be before the start date.' using errcode = '22023';
  end if;
  if extract(year from p_start) <> extract(year from p_end) then
    raise exception 'A leave request must start and end within the same calendar year.' using errcode = '22023';
  end if;
  if p_start < current_date then
    raise exception 'The start date cannot be in the past.' using errcode = '22023';
  end if;
  v_min := coalesce((select value::int from public.system_settings where key = 'min_advance_days'), 5);
  if not v_type.advance_exempt and p_start < current_date + v_min then
    raise exception 'This leave type must be filed at least % day(s) in advance.', v_min using errcode = '22023';
  end if;
  v_days := public.working_days(p_start, p_end);
  if v_days < 1 then
    raise exception 'The selected range has no working days.' using errcode = '22023';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 1 then
    raise exception 'Enter a reason for your leave.' using errcode = '22023';
  end if;
  if v_type.requires_document and coalesce(p_attachment_path, '') = '' then
    raise exception 'This leave type requires a supporting document.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.leave_applications
     where user_id = auth.uid() and status in ('pending', 'approved')
       and start_date <= p_end and end_date >= p_start
  ) then
    raise exception 'These dates overlap an existing leave request.' using errcode = '22023';
  end if;

  v_year := extract(year from p_start)::int;
  select * into v_balance from public.leave_balance(auth.uid(), p_type, v_year);
  if v_days > v_balance.available then
    raise exception 'This request exceeds your available % credits (% day(s) available).',
      v_type.name, v_balance.available using errcode = '22023';
  end if;

  insert into public.leave_applications
    (user_id, leave_type_id, start_date, end_date, working_days, reason, attachment_path, attachment_name)
  values
    (auth.uid(), p_type, p_start, p_end, v_days, left(trim(p_reason), 500), p_attachment_path, p_attachment_name)
  returning id into v_id;

  insert into public.leave_approvals (application_id, action, actor_id)
  values (v_id, 'submitted', auth.uid());

  for v_reviewer in
    select id from public.profiles
     where role = 'admin' and status = 'active' and id <> auth.uid()
  loop
    insert into public.notifications (user_id, title, body, link)
    values (v_reviewer, 'Leave request awaiting review',
      v_user.full_name || ' submitted a ' || v_type.name || ' request.', '/approvals');
  end loop;

  insert into public.audit_logs (user_id, user_name, role, action, entity, entity_id, details)
  values (auth.uid(), v_user.full_name, v_user.role::text, 'request.create',
    'leave_application', v_id::text, v_type.name || ' submitted (' || v_days || ' day(s)).');

  return v_id;
end $$;

-- Approve or reject a pending application. Only an administrator or the
-- applicant's assigned manager may decide, and never their own request.
create or replace function public.review_leave_application(
  p_id uuid,
  p_action text,
  p_comment text default null
) returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_app      public.leave_applications%rowtype;
  v_reviewer public.profiles%rowtype;
  v_type     public.leave_types%rowtype;
  v_balance  record;
begin
  if auth.uid() is null then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  select * into v_reviewer from public.profiles where id = auth.uid();
  if v_reviewer.id is null or v_reviewer.status <> 'active' then
    raise exception 'Your account is not active.' using errcode = '42501';
  end if;
  select * into v_app from public.leave_applications where id = p_id for update;
  if v_app.id is null then
    raise exception 'Leave request not found.' using errcode = 'P0002';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'This request has already been decided.' using errcode = '22023';
  end if;
  if v_app.user_id = auth.uid() then
    raise exception 'You cannot review your own request.' using errcode = '42501';
  end if;
  if not (
    v_reviewer.role = 'admin'
    or (v_reviewer.role = 'manager' and public.manages(v_app.user_id))
  ) then
    raise exception 'You are not allowed to review this request.' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'reject') then
    raise exception 'Choose approve or reject.' using errcode = '22023';
  end if;
  if p_action = 'reject' and coalesce(trim(p_comment), '') = '' then
    raise exception 'Please provide a reason when rejecting a leave request.' using errcode = '22023';
  end if;

  select * into v_type from public.leave_types where id = v_app.leave_type_id;
  if p_action = 'approve' then
    select * into v_balance
      from public.leave_balance(v_app.user_id, v_app.leave_type_id, extract(year from v_app.start_date)::int);
    if v_app.working_days > v_balance.available then
      raise exception 'Approving this request would exceed the employee''s % entitlement.', v_type.name using errcode = '22023';
    end if;
  end if;

  update public.leave_applications
     set status = case when p_action = 'approve' then 'approved'::public.leave_status else 'rejected'::public.leave_status end,
         reviewed_by = auth.uid(),
         reviewed_at = now(),
         review_comment = nullif(trim(coalesce(p_comment, '')), '')
   where id = p_id;

  insert into public.leave_approvals (application_id, action, actor_id, comment)
  values (p_id, case when p_action = 'approve' then 'approved' else 'rejected' end,
          auth.uid(), nullif(trim(coalesce(p_comment, '')), ''));

  insert into public.notifications (user_id, title, body, link)
  values (
    v_app.user_id,
    case when p_action = 'approve' then 'Leave request approved' else 'Leave request rejected' end,
    case when p_action = 'approve'
      then 'Your ' || v_type.name || ' request was approved.'
      else 'Your ' || v_type.name || ' request was rejected. Reason: ' || coalesce(p_comment, '')
    end,
    '/requests/' || p_id
  );

  insert into public.audit_logs (user_id, user_name, role, action, entity, entity_id, details)
  values (
    auth.uid(), v_reviewer.full_name, v_reviewer.role::text,
    case when p_action = 'approve' then 'request.approve' else 'request.reject' end,
    'leave_application', p_id::text,
    v_type.name || ' ' || case when p_action = 'approve' then 'approved' else 'rejected' end || '.'
  );
end $$;

-- Cancel one of your own pending applications.
create or replace function public.cancel_leave_application(p_id uuid)
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_app public.leave_applications%rowtype;
  v_user public.profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Please sign in.' using errcode = '42501'; end if;
  select * into v_user from public.profiles where id = auth.uid();
  select * into v_app from public.leave_applications where id = p_id for update;
  if v_app.id is null then raise exception 'Leave request not found.' using errcode = 'P0002'; end if;
  if v_app.user_id <> auth.uid() then raise exception 'You can only cancel your own request.' using errcode = '42501'; end if;
  if v_app.status <> 'pending' then raise exception 'Only pending requests can be cancelled.' using errcode = '22023'; end if;

  update public.leave_applications set status = 'cancelled', cancelled_at = now() where id = p_id;
  insert into public.leave_approvals (application_id, action, actor_id) values (p_id, 'cancelled', auth.uid());
  insert into public.audit_logs (user_id, user_name, role, action, entity, entity_id, details)
  values (auth.uid(), v_user.full_name, v_user.role::text, 'request.cancel', 'leave_application', p_id::text, 'Leave request cancelled.');
end $$;

-- Administrators set an employee's yearly entitlement for one type.
create or replace function public.set_leave_entitlement(
  p_user uuid,
  p_type uuid,
  p_year integer,
  p_days numeric
) returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_admin public.profiles%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Only administrators can change leave credits.' using errcode = '42501';
  end if;
  if p_days < 0 or p_days > 365 then
    raise exception 'Entitled days must be between 0 and 365.' using errcode = '22023';
  end if;
  select * into v_admin from public.profiles where id = auth.uid();
  insert into public.leave_balances (user_id, leave_type_id, year, entitled_days, updated_at)
  values (p_user, p_type, p_year, p_days, now())
  on conflict (user_id, leave_type_id, year)
  do update set entitled_days = excluded.entitled_days, updated_at = now();
  insert into public.audit_logs (user_id, user_name, role, action, entity, entity_id, details)
  values (auth.uid(), v_admin.full_name, 'admin', 'employee.credits', 'profile', p_user::text,
    'Entitlement set to ' || p_days || ' day(s) for ' || p_year || '.');
end $$;

-- Mark notifications read (own only, enforced by RLS).
-- Direct update on notifications is sufficient.

-- ---------------------------------------------------------------- permissions
revoke execute on function public.submit_leave_application(uuid, date, date, text, text, text) from public, anon;
revoke execute on function public.review_leave_application(uuid, text, text) from public, anon;
revoke execute on function public.cancel_leave_application(uuid) from public, anon;
revoke execute on function public.set_leave_entitlement(uuid, uuid, integer, numeric) from public, anon;
/* Internal balance helper: only the secure functions above may call it.
   Exposing it would let a user probe another employee's balances. */
revoke execute on function public.leave_balance(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.submit_leave_application(uuid, date, date, text, text, text) to authenticated;
grant execute on function public.review_leave_application(uuid, text, text) to authenticated;
grant execute on function public.cancel_leave_application(uuid) to authenticated;
grant execute on function public.set_leave_entitlement(uuid, uuid, integer, numeric) to authenticated;

-- ----------------------------------------------------------------------- RLS
alter table public.departments        enable row level security;
alter table public.profiles           enable row level security;
alter table public.leave_types        enable row level security;
alter table public.leave_balances     enable row level security;
alter table public.leave_applications enable row level security;
alter table public.leave_approvals    enable row level security;
alter table public.holidays           enable row level security;
alter table public.notifications      enable row level security;
alter table public.announcements      enable row level security;
alter table public.audit_logs         enable row level security;
alter table public.system_settings    enable row level security;
alter table public.payroll_runs       enable row level security;
alter table public.payslips           enable row level security;

-- departments
drop policy if exists departments_read on public.departments;
create policy departments_read on public.departments for select to authenticated using (true);
drop policy if exists departments_admin on public.departments;
create policy departments_admin on public.departments for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- profiles
drop policy if exists profiles_read_self on public.profiles;
create policy profiles_read_self on public.profiles for select to authenticated using (id = auth.uid());
drop policy if exists profiles_read_team on public.profiles;
create policy profiles_read_team on public.profiles for select to authenticated
  using (public.is_manager() and manager_id = auth.uid());
drop policy if exists profiles_read_admin on public.profiles;
create policy profiles_read_admin on public.profiles for select to authenticated using (public.is_admin());
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists profiles_update_admin on public.profiles;
create policy profiles_update_admin on public.profiles for update to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- leave types
drop policy if exists leave_types_read on public.leave_types;
create policy leave_types_read on public.leave_types for select to authenticated using (true);
drop policy if exists leave_types_admin on public.leave_types;
create policy leave_types_admin on public.leave_types for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- balances (read only; writes go through secure functions)
drop policy if exists balances_read_self on public.leave_balances;
create policy balances_read_self on public.leave_balances for select to authenticated using (user_id = auth.uid());
drop policy if exists balances_read_team on public.leave_balances;
create policy balances_read_team on public.leave_balances for select to authenticated
  using (public.is_manager() and public.manages(user_id));
drop policy if exists balances_read_admin on public.leave_balances;
create policy balances_read_admin on public.leave_balances for select to authenticated using (public.is_admin());

-- applications (read only; writes go through secure functions)
drop policy if exists applications_read_self on public.leave_applications;
create policy applications_read_self on public.leave_applications for select to authenticated using (user_id = auth.uid());
drop policy if exists applications_read_team on public.leave_applications;
create policy applications_read_team on public.leave_applications for select to authenticated
  using (public.is_manager() and public.manages(user_id));
drop policy if exists applications_read_admin on public.leave_applications;
create policy applications_read_admin on public.leave_applications for select to authenticated using (public.is_admin());

-- approval history follows the application's visibility
drop policy if exists approvals_read on public.leave_approvals;
create policy approvals_read on public.leave_approvals for select to authenticated
  using (exists (select 1 from public.leave_applications a where a.id = application_id));

-- holidays
drop policy if exists holidays_read on public.holidays;
create policy holidays_read on public.holidays for select to authenticated using (true);
drop policy if exists holidays_admin on public.holidays;
create policy holidays_admin on public.holidays for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- notifications
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- announcements
drop policy if exists announcements_read on public.announcements;
create policy announcements_read on public.announcements for select to authenticated using (true);
drop policy if exists announcements_admin on public.announcements;
create policy announcements_admin on public.announcements for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- audit logs: administrators only, read only
drop policy if exists audit_read_admin on public.audit_logs;
create policy audit_read_admin on public.audit_logs for select to authenticated using (public.is_admin());

-- settings
drop policy if exists settings_read on public.system_settings;
create policy settings_read on public.system_settings for select to authenticated using (true);
/* The company name is the only setting shown on the public sign-in page. */
drop policy if exists settings_read_public on public.system_settings;
create policy settings_read_public on public.system_settings for select to anon using (key = 'company_name');
drop policy if exists settings_admin on public.system_settings;
create policy settings_admin on public.system_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- payroll
create or replace function public.has_payslip(p_run uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select exists (select 1 from public.payslips p where p.run_id = p_run and p.user_id = auth.uid()) $$;

create or replace function public.run_is_published(p_run uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp
as $$ select exists (select 1 from public.payroll_runs r where r.id = p_run and r.status in ('finalized', 'paid')) $$;

drop policy if exists payroll_admin on public.payroll_runs;
create policy payroll_admin on public.payroll_runs for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists payroll_read_own on public.payroll_runs;
create policy payroll_read_own on public.payroll_runs for select to authenticated
  using (status in ('finalized', 'paid') and public.has_payslip(id));
drop policy if exists payslips_admin on public.payslips;
create policy payslips_admin on public.payslips for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists payslips_read_own on public.payslips;
create policy payslips_read_own on public.payslips for select to authenticated
  using (user_id = auth.uid() and public.run_is_published(run_id));

-- ------------------------------------------------------------------- storage
insert into storage.buckets (id, name, public)
values ('leave-documents', 'leave-documents', false)
on conflict (id) do nothing;

drop policy if exists leave_docs_insert on storage.objects;
create policy leave_docs_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'leave-documents'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists leave_docs_read on storage.objects;
create policy leave_docs_read on storage.objects for select to authenticated
  using (
    bucket_id = 'leave-documents'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
  );

drop policy if exists leave_docs_delete on storage.objects;
create policy leave_docs_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'leave-documents'
    and (owner::text = auth.uid()::text or public.is_admin())
  );

-- ------------------------------------------------------------- reference data
insert into public.leave_types (name, color, default_days, paid, requires_document, advance_exempt, applies_to)
values
  ('Vacation Leave', '#356859', 15, true, false, false, 'all'),
  ('Sick Leave', '#a34a42', 10, true, false, true, 'all'),
  ('Emergency Leave', '#8a6420', 3, true, false, true, 'all'),
  ('Maternity Leave', '#7d5f91', 105, true, true, false, 'female'),
  ('Paternity Leave', '#4c6b7a', 7, true, true, false, 'male'),
  ('Leave Without Pay', '#66736b', 30, false, false, false, 'all'),
  ('Service Incentive Leave (SIL)', '#356859', 5, true, false, false, 'all'),
  ('Solo Parent Leave', '#5b6fa0', 7, true, true, false, 'all'),
  ('VAWC Leave', '#a34a5f', 10, true, true, false, 'female'),
  ('Special Leave for Women (Magna Carta)', '#8d5f9a', 60, true, true, false, 'female'),
  ('Adoption Leave', '#6f8352', 60, true, true, false, 'female')
on conflict (name) do nothing;

insert into public.system_settings (key, value) values
  ('company_name', 'Northstar Solutions'),
  ('min_advance_days', '5')
on conflict (key) do nothing;

-- Philippine public holidays for the current year.
insert into public.holidays (date, name)
select d, n from (
  select date_trunc('year', now())::date + interval '0 month'   as d, 'New Year''s Day' as n
  union all select date_trunc('year', now())::date + interval '3 months 8 days',  'Araw ng Kagitingan'
  union all select date_trunc('year', now())::date + interval '4 months',        'Labor Day'
  union all select date_trunc('year', now())::date + interval '5 months 11 days', 'Independence Day'
  union all select date_trunc('year', now())::date + interval '7 months 20 days', 'Ninoy Aquino Day'
  union all select date_trunc('year', now())::date + interval '7 months 30 days', 'National Heroes Day'
  union all select date_trunc('year', now())::date + interval '10 months 29 days', 'Bonifacio Day'
  union all select date_trunc('year', now())::date + interval '11 months 24 days', 'Christmas Day'
  union all select date_trunc('year', now())::date + interval '11 months 29 days', 'Rizal Day'
) x
on conflict (date) do nothing;

-- ============================================================================
-- Administrator promotion (run AFTER inviting alhakimhaji2@gmail.com from
-- Authentication -> Users -> Invite user):
--
--   do $$
--   declare v_id uuid;
--   begin
--     select id into v_id
--       from public.profiles
--      where lower(email) = lower('alhakimhaji2@gmail.com');
--     if v_id is null then
--       raise exception 'No profile found. Invite alhakimhaji2@gmail.com first.';
--     end if;
--     update public.profiles
--        set role = 'admin', status = 'active', full_name = 'Al Hakim'
--      where id = v_id;
--     raise notice 'Promoted administrator %', v_id;
--   end $$;
--
-- The snippet resolves the invited user's UUID from the email and updates only
-- that row; it stops with an error if the account does not exist.
--
-- Never create administrator accounts through the public sign-up form:
-- the handle_new_user trigger always creates accounts as pending employees.
-- ============================================================================
