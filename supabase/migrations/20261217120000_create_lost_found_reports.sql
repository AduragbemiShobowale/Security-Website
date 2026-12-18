
-- Lost & Found reporting system

create extension if not exists pgcrypto;

create table if not exists public.lost_found_reports (
    id uuid primary key default gen_random_uuid(),

    reference_number text unique not null
        default ('FS-' || upper(substr(gen_random_uuid()::text, 1, 8))),

    category text not null check (
        category in (
            'lost_item',
            'found_item',
            'missing_person_child',
            'missing_parent'
        )
    ),

    subject_name text,
    subject_age integer,
    item_name text,
    item_type text,
    item_brand text,
    item_color text,
    identifying_marks text,

    description text,
    gender text,
    physical_description text,
    clothing_description text,

    lost_location text,
    lost_date timestamptz,

    last_seen_location text,
    last_seen_date timestamptz,

    found_location text,
    found_date timestamptz,

    reporter_name text not null,
    reporter_phone text not null,
    reporter_email text,

    relationship_to_person text,

    photo_path text,
    photo_url text,
    photo_public_id text,

    status text not null default 'pending' check (
        status in (
            'pending',
            'under_review',
            'published',
            'found',
            'returned',
            'reunited',
            'closed',
            'rejected'
        )
    ),

    admin_notes text,
    reviewed_by uuid references auth.users(id),
    reviewed_at timestamptz,
    resolved_at timestamptz,

    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Add missing columns to existing installations.
alter table public.lost_found_reports
    add column if not exists item_type text,
    add column if not exists item_brand text,
    add column if not exists item_color text,
    add column if not exists identifying_marks text,
    add column if not exists lost_location text,
    add column if not exists lost_date timestamptz,
    add column if not exists clothing_description text,
    add column if not exists photo_url text,
    add column if not exists photo_public_id text;

create index if not exists lost_found_reports_category_idx
    on public.lost_found_reports(category);

create index if not exists lost_found_reports_status_idx
    on public.lost_found_reports(status);

create index if not exists lost_found_reports_created_at_idx
    on public.lost_found_reports(created_at desc);

create index if not exists lost_found_reports_reference_idx
    on public.lost_found_reports(reference_number);

alter table public.lost_found_reports enable row level security;

drop policy if exists "Admins can view lost found reports"
    on public.lost_found_reports;

drop policy if exists "Admins can update lost found reports"
    on public.lost_found_reports;

drop policy if exists "Admins can delete lost found reports"
    on public.lost_found_reports;

drop policy if exists "Public can submit lost found reports"
    on public.lost_found_reports;

revoke all on public.lost_found_reports from anon;
revoke all on public.lost_found_reports from authenticated;

grant select, update, delete
on public.lost_found_reports
to authenticated;

create policy "Admins can view lost found reports"
on public.lost_found_reports
for select
to authenticated
using ((select public.is_admin()));

create policy "Admins can update lost found reports"
on public.lost_found_reports
for update
to authenticated
using ((select public.is_admin()))
with check ((select public.is_admin()));

create policy "Admins can delete lost found reports"
on public.lost_found_reports
for delete
to authenticated
using ((select public.is_admin()));

create or replace function public.update_lost_found_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists update_lost_found_reports_updated_at
on public.lost_found_reports;

create trigger update_lost_found_reports_updated_at
before update on public.lost_found_reports
for each row
execute function public.update_lost_found_updated_at();

-- Private photo storage.
insert into storage.buckets (
    id,
    name,
    public,
    file_size_limit,
    allowed_mime_types
)
values (
    'lost-found-photos',
    'lost-found-photos',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
    public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "Admins can view lost found photos"
on storage.objects;

drop policy if exists "Admins can delete lost found photos"
on storage.objects;

create policy "Admins can view lost found photos"
on storage.objects
for select
to authenticated
using (
    bucket_id = 'lost-found-photos'
    and (select public.is_admin())
);

create policy "Admins can delete lost found photos"
on storage.objects
for delete
to authenticated
using (
    bucket_id = 'lost-found-photos'
    and (select public.is_admin())
);
