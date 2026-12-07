-- ThesisVault PostgreSQL Schema and Row-Level Security Policies
-- Run this script in the Supabase SQL Editor for a fresh deployment.

-- 1. Profiles table (extends Supabase auth.users)
create table if not exists public.profiles (
  id uuid references auth.users(id) on delete cascade primary key,
  name text not null,
  roll_number text,
  role text not null check (role in ('student', 'supervisor', 'admin', 'evaluator')),
  created_at timestamp with time zone default now()
);

-- 2. Theses table
create table if not exists public.theses (
  id uuid default gen_random_uuid() primary key,
  owner_id uuid references public.profiles(id) on delete cascade not null,
  supervisor_id uuid references public.profiles(id),
  title text not null,
  abstract text,
  program text default 'BS Computer Science',
  year integer default extract(year from now()),
  keywords text,
  status text default 'draft' check (status in ('draft', 'submitted', 'review', 'approved', 'rejected', 'published')),
  file_path text,
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- 3. Thesis versions table
create table if not exists public.thesis_versions (
  id uuid default gen_random_uuid() primary key,
  thesis_id uuid references public.theses(id) on delete cascade not null,
  file_path text not null,
  version_number integer not null,
  uploaded_by uuid references public.profiles(id),
  note text,
  uploaded_at timestamp with time zone default now()
);

-- 4. Reviews table
create table if not exists public.reviews (
  id uuid default gen_random_uuid() primary key,
  thesis_id uuid references public.theses(id) on delete cascade not null,
  reviewer_id uuid references public.profiles(id) not null,
  decision text check (decision in ('approved', 'rejected', 'request_changes')),
  comment text,
  created_at timestamp with time zone default now()
);

-- 5. Supervisor requests table
create table if not exists public.supervisor_requests (
  id uuid default gen_random_uuid() primary key,
  student_id uuid references public.profiles(id) on delete cascade not null,
  supervisor_id uuid references public.profiles(id) on delete cascade not null,
  thesis_title text,
  message text not null,
  status text default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamp with time zone default now(),
  updated_at timestamp with time zone default now()
);

-- Enable Row-Level Security
alter table public.profiles enable row level security;
alter table public.theses enable row level security;
alter table public.thesis_versions enable row level security;
alter table public.reviews enable row level security;
alter table public.supervisor_requests enable row level security;

-- Grant schema and table privileges alongside RLS
grant usage on schema public to anon, authenticated;
grant select on public.profiles, public.theses to anon;
grant select, insert, update, delete on public.profiles, public.theses, public.thesis_versions, public.reviews, public.supervisor_requests to authenticated;

-- Drop older policies if re-running script
drop policy if exists "profiles_select_all" on public.profiles;
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;

drop policy if exists "theses_insert_own" on public.theses;
drop policy if exists "theses_update_own" on public.theses;
drop policy if exists "theses_update_staff" on public.theses;
drop policy if exists "theses_select" on public.theses;

drop policy if exists "reviews_insert_staff" on public.reviews;
drop policy if exists "reviews_select_authorized" on public.reviews;

drop policy if exists "versions_select" on public.thesis_versions;
drop policy if exists "versions_insert" on public.thesis_versions;

drop policy if exists "sup_requests_insert_student" on public.supervisor_requests;
drop policy if exists "sup_requests_select_participant" on public.supervisor_requests;
drop policy if exists "sup_requests_update_supervisor" on public.supervisor_requests;

-- Profiles policies
create policy "profiles_select_all"
  on public.profiles for select
  using (true);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id);

-- Theses policies
create policy "theses_insert_own"
  on public.theses for insert
  with check (auth.uid() = owner_id);

create policy "theses_update_own"
  on public.theses for update
  using (auth.uid() = owner_id);

create policy "theses_update_staff"
  on public.theses for update
  using (
    exists (
      select 1 from public.profiles
      where id = auth.uid() and role in ('admin', 'supervisor', 'evaluator')
    )
  );

create policy "theses_select"
  on public.theses for select
  using (
    status = 'published'
    or auth.uid() = owner_id
    or auth.uid() = supervisor_id
    or exists (
      select 1 from public.profiles
      where id = auth.uid() and role in ('admin', 'evaluator')
    )
  );

-- Reviews policies
create policy "reviews_insert_staff"
  on public.reviews for insert
  with check (auth.uid() = reviewer_id);

create policy "reviews_select_authorized"
  on public.reviews for select
  using (
    auth.uid() = reviewer_id
    or exists (
      select 1 from public.theses
      where id = thesis_id and owner_id = auth.uid()
    )
    or exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'admin'
    )
  );

-- Thesis versions policies
create policy "versions_select"
  on public.thesis_versions for select
  using (
    exists (
      select 1 from public.theses
      where id = thesis_id
      and (
        owner_id = auth.uid()
        or supervisor_id = auth.uid()
        or exists (
          select 1 from public.profiles
          where id = auth.uid() and role in ('admin', 'evaluator')
        )
      )
    )
  );

create policy "versions_insert"
  on public.thesis_versions for insert
  with check (auth.uid() = uploaded_by);

-- Supervisor requests policies
create policy "sup_requests_insert_student"
  on public.supervisor_requests for insert
  with check (auth.uid() = student_id);

create policy "sup_requests_select_participant"
  on public.supervisor_requests for select
  using (auth.uid() = student_id or auth.uid() = supervisor_id);

create policy "sup_requests_update_supervisor"
  on public.supervisor_requests for update
  using (auth.uid() = supervisor_id);

-- Storage bucket and object policies
insert into storage.buckets (id, name, public)
values ('theses', 'theses', false)
on conflict (id) do nothing;

drop policy if exists "storage_upload_authenticated" on storage.objects;
drop policy if exists "storage_select_authenticated" on storage.objects;
drop policy if exists "storage_select_published" on storage.objects;

create policy "storage_upload_authenticated"
  on storage.objects for insert
  with check (
    bucket_id = 'theses'
    and auth.role() = 'authenticated'
  );

create policy "storage_select_authenticated"
  on storage.objects for select
  using (
    bucket_id = 'theses'
    and auth.role() = 'authenticated'
  );

create policy "storage_select_published"
  on storage.objects for select
  using (
    bucket_id = 'theses'
    and exists (
      select 1 from public.theses
      where file_path = name
      and status = 'published'
    )
  );

-- Trigger to automatically create a profile row when a user signs up
create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, name, role, roll_number)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', 'User'),
    coalesce(new.raw_user_meta_data->>'role', 'student'),
    coalesce(new.raw_user_meta_data->>'roll_number', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill profiles for any auth.users created before this trigger existed
insert into public.profiles (id, name, role, roll_number)
select
  u.id,
  coalesce(u.raw_user_meta_data->>'name', split_part(u.email, '@', 1), 'User'),
  case
    when u.raw_user_meta_data->>'role' in ('student', 'supervisor', 'admin', 'evaluator')
      then u.raw_user_meta_data->>'role'
    else 'student'
  end,
  coalesce(u.raw_user_meta_data->>'roll_number', '')
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);
