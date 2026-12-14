-- Separate download-only photo collections from the photos used for the
-- already completed student selection. Existing selection rows and files stay intact.

create table if not exists public.student_download_photos (
  id uuid primary key default gen_random_uuid(),
  student_id integer not null references public.estudiantes(id) on delete cascade,
  ordinal smallint not null check (ordinal between 1 and 20),
  original_path text not null unique,
  preview_path text not null unique,
  width_px integer,
  height_px integer,
  created_at timestamptz not null default now(),
  unique (student_id, ordinal)
);

alter table public.student_download_photos
  drop constraint if exists student_download_photos_ordinal_check;
alter table public.student_download_photos
  add constraint student_download_photos_ordinal_check check (ordinal between 1 and 20);

create index if not exists student_download_photos_student_idx
  on public.student_download_photos(student_id, ordinal);

alter table public.student_download_photos enable row level security;

drop policy if exists "Editors manage download photos" on public.student_download_photos;
create policy "Editors manage download photos"
  on public.student_download_photos for all to authenticated
  using (public.is_photo_editor())
  with check (public.is_photo_editor());

drop policy if exists "Students read own download photos" on public.student_download_photos;
create policy "Students read own download photos"
  on public.student_download_photos for select to authenticated
  using (student_id = public.current_portal_student_id());

-- Keep existing selection previews available and additionally authorize only
-- the preview objects linked to the authenticated student's download gallery.
create or replace function public.can_student_read_preview(p_object_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_portal_accounts spa
    join public.student_photos sp on sp.student_id = spa.student_id
    where spa.auth_user_id = auth.uid()
      and sp.preview_path = p_object_name
  ) or exists (
    select 1
    from public.student_download_photos dp
    where dp.student_id = public.current_portal_student_id()
      and dp.preview_path = p_object_name
  ) or exists (
    select 1
    from public.student_portal_accounts spa
    join public.estudiantes e on e.id = spa.student_id
    join public.selection_settings ss on e.plan_id in (ss.plan1_id, ss.plan2_id)
    join public.photo_campaigns c on c.id = ss.campaign_id
    where spa.auth_user_id = auth.uid()
      and c.center_image_path = p_object_name
  );
$$;
revoke all on function public.can_student_read_preview(text) from public, anon;
grant execute on function public.can_student_read_preview(text) to authenticated;

-- Download-gallery originals have no deadline. Selection originals retain
-- the existing campaign deadline check.
create or replace function public.can_student_download_original(p_object_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.student_portal_accounts spa
    join public.student_photos sp on sp.student_id = spa.student_id
    join public.photo_campaigns c on c.id = sp.campaign_id
    where spa.auth_user_id = auth.uid()
      and sp.original_path = p_object_name
      and (c.opens_at is null or now() >= c.opens_at)
      and (c.closes_at is null or now() < c.closes_at)
  ) or exists (
    select 1
    from public.student_download_photos dp
    where dp.student_id = public.current_portal_student_id()
      and dp.original_path = p_object_name
  );
$$;
revoke all on function public.can_student_download_original(text) from public, anon;
grant execute on function public.can_student_download_original(text) to authenticated;

drop policy if exists "Students read own private previews" on storage.objects;
create policy "Students read own private previews"
  on storage.objects for select to authenticated
  using (bucket_id = 'student-previews' and public.can_student_read_preview(name));

drop policy if exists "Students download own originals before deadline" on storage.objects;
create policy "Students download own originals before deadline"
  on storage.objects for select to authenticated
  using (bucket_id = 'student-originals' and public.can_student_download_original(name));
