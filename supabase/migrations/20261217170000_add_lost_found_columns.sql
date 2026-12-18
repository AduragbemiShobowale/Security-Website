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

-- Refresh Supabase's schema cache.
notify pgrst, 'reload schema';