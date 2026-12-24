-- Ihsan Abu Ajwa Academy: Supabase Postgres schema
-- Identity remains Firebase Authentication. Configure Firebase as a Third-Party
-- Auth provider in Supabase before enabling browser reads/writes with the anon key.
-- Firebase UID is taken from the verified JWT "sub" claim.

create extension if not exists pgcrypto;

create table if not exists public.student_profiles (
  firebase_uid text primary key,
  display_name text not null default '',
  email text not null default '',
  phone text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admins (
  firebase_uid text primary key,
  created_at timestamptz not null default now()
);

create table if not exists public.courses (
  id text primary key,
  title text not null,
  stage text not null,
  grade text not null,
  subject text not null default 'اللغة الفرنسية',
  description text not null default '',
  price numeric(10,2) not null default 0 check (price >= 0),
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lessons (
  id text primary key,
  course_id text not null references public.courses(id) on delete cascade,
  title text not null,
  description text not null default '',
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Private lesson assets are separated so public lesson listings never reveal video URLs or file paths.
create table if not exists public.lesson_assets (
  lesson_id text primary key references public.lessons(id) on delete cascade,
  video_url text,
  file_path text,
  file_name text,
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null,
  email text not null default '',
  course_id text not null references public.courses(id),
  course_title text not null,
  amount numeric(10,2) not null check (amount >= 0),
  receipt_path text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text
);

create table if not exists public.entitlements (
  id uuid primary key default gen_random_uuid(),
  firebase_uid text not null,
  course_id text not null references public.courses(id) on delete cascade,
  payment_request_id uuid unique references public.payment_requests(id),
  granted_at timestamptz not null default now(),
  unique(firebase_uid, course_id)
);

create table if not exists public.academy_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists lessons_course_order_idx on public.lessons(course_id, sort_order);
create index if not exists payment_requests_student_idx on public.payment_requests(firebase_uid, created_at desc);
create index if not exists payment_requests_status_idx on public.payment_requests(status, created_at desc);
create index if not exists entitlements_student_idx on public.entitlements(firebase_uid);

create or replace function public.is_academy_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.admins a
    where a.firebase_uid = (select auth.jwt() ->> 'sub')
  );
$$;

alter table public.student_profiles enable row level security;
alter table public.admins enable row level security;
alter table public.courses enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_assets enable row level security;
alter table public.payment_requests enable row level security;
alter table public.entitlements enable row level security;
alter table public.academy_settings enable row level security;

drop policy if exists "student reads own profile" on public.student_profiles;
create policy "student reads own profile" on public.student_profiles for select
using (firebase_uid = (select auth.jwt() ->> 'sub') or public.is_academy_admin());
drop policy if exists "student creates own profile" on public.student_profiles;
create policy "student creates own profile" on public.student_profiles for insert
with check (firebase_uid = (select auth.jwt() ->> 'sub'));
drop policy if exists "student updates own profile" on public.student_profiles;
create policy "student updates own profile" on public.student_profiles for update
using (firebase_uid = (select auth.jwt() ->> 'sub'))
with check (firebase_uid = (select auth.jwt() ->> 'sub'));

drop policy if exists "admin reads own admin record" on public.admins;
create policy "admin reads own admin record" on public.admins for select
using (firebase_uid = (select auth.jwt() ->> 'sub'));

drop policy if exists "published courses are readable" on public.courses;
create policy "published courses are readable" on public.courses for select
using (is_published or public.is_academy_admin());
drop policy if exists "admins manage courses" on public.courses;
create policy "admins manage courses" on public.courses for all
using (public.is_academy_admin()) with check (public.is_academy_admin());

drop policy if exists "lesson titles are readable" on public.lessons;
create policy "lesson titles are readable" on public.lessons for select
using (
  public.is_academy_admin()
  or exists (
    select 1 from public.courses c
    where c.id = lessons.course_id and c.is_published
  )
);
drop policy if exists "admins manage lessons" on public.lessons;
create policy "admins manage lessons" on public.lessons for all
using (public.is_academy_admin()) with check (public.is_academy_admin());

drop policy if exists "students read entitled lesson assets" on public.lesson_assets;
create policy "students read entitled lesson assets" on public.lesson_assets for select
using (
  public.is_academy_admin()
  or exists (
    select 1 from public.lessons l
    join public.entitlements e on e.course_id = l.course_id
    where l.id = lesson_assets.lesson_id
      and e.firebase_uid = (select auth.jwt() ->> 'sub')
  )
);
drop policy if exists "admins manage lesson assets" on public.lesson_assets;
create policy "admins manage lesson assets" on public.lesson_assets for all
using (public.is_academy_admin()) with check (public.is_academy_admin());

drop policy if exists "students create own payment requests" on public.payment_requests;
create policy "students create own payment requests" on public.payment_requests for insert
with check (
  firebase_uid = (select auth.jwt() ->> 'sub')
  and status = 'pending'
  and exists (
    select 1 from public.courses c
    where c.id = course_id and c.is_published and c.price = amount
  )
);
drop policy if exists "students and admins read payment requests" on public.payment_requests;
create policy "students and admins read payment requests" on public.payment_requests for select
using (firebase_uid = (select auth.jwt() ->> 'sub') or public.is_academy_admin());
drop policy if exists "admins review payment requests" on public.payment_requests;
create policy "admins review payment requests" on public.payment_requests for update
using (public.is_academy_admin()) with check (public.is_academy_admin());
drop policy if exists "admins delete payment requests" on public.payment_requests;
create policy "admins delete payment requests" on public.payment_requests for delete
using (public.is_academy_admin());

drop policy if exists "students read own entitlements" on public.entitlements;
create policy "students read own entitlements" on public.entitlements for select
using (firebase_uid = (select auth.jwt() ->> 'sub') or public.is_academy_admin());
drop policy if exists "admins manage entitlements" on public.entitlements;
create policy "admins manage entitlements" on public.entitlements for all
using (public.is_academy_admin()) with check (public.is_academy_admin());

drop policy if exists "public reads safe settings" on public.academy_settings;
create policy "public reads safe settings" on public.academy_settings for select
using (key in ('public_contact','payment_instructions'));
drop policy if exists "admins manage settings" on public.academy_settings;
create policy "admins manage settings" on public.academy_settings for all
using (public.is_academy_admin()) with check (public.is_academy_admin());

-- IMPORTANT: never insert admin rows from the browser. Add the Firebase UID
-- of the trusted administrator from the Supabase SQL editor using the project owner account.
