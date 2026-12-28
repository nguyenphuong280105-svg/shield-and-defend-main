-- Defend & Shield — Supabase schema
-- Apply with:  npx supabase db push
-- or paste into the Supabase SQL editor.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.audit_kind as enum ('ekyc', 'shield');
create type public.audit_status as enum ('pass', 'fake', 'protected', 'failed');

-- ---------------------------------------------------------------------------
-- Tamper-evident audit chain
-- ---------------------------------------------------------------------------
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind public.audit_kind not null,
  status public.audit_status not null,
  hash_id text not null unique,
  prev_hash text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index audit_logs_user_created_idx
  on public.audit_logs (user_id, created_at desc);

alter table public.audit_logs enable row level security;

create policy "audit_logs_select_own"
  on public.audit_logs for select
  to authenticated
  using (auth.uid() = user_id);

create policy "audit_logs_insert_own"
  on public.audit_logs for insert
  to authenticated
  with check (auth.uid() = user_id);

-- Only the SQL function may append; clients cannot update/delete the chain.
create or replace function public.append_audit_log(
  p_kind public.audit_kind,
  p_status public.audit_status,
  p_hash_id text,
  p_payload jsonb default '{}'::jsonb
)
returns public.audit_logs
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_prev text;
  v_row public.audit_logs;
begin
  if auth.uid() is null then
    raise exception 'append_audit_log requires an authenticated user';
  end if;

  select hash_id
    into v_prev
    from public.audit_logs
   where user_id = auth.uid()
   order by created_at desc
   limit 1;

  insert into public.audit_logs (user_id, kind, status, hash_id, prev_hash, payload)
  values (auth.uid(), p_kind, p_status, p_hash_id, v_prev, coalesce(p_payload, '{}'::jsonb))
  returning * into v_row;

  return v_row;
end;
$$;

revoke execute on function public.append_audit_log(public.audit_kind, public.audit_status, text, jsonb) from public;
grant execute on function public.append_audit_log(public.audit_kind, public.audit_status, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Shield (FGSM) results
-- ---------------------------------------------------------------------------
create table public.shield_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  original_path text,
  protected_path text not null,
  epsilon numeric(5, 4) not null check (epsilon > 0 and epsilon <= 0.1),
  evasion_score numeric(5, 4) not null check (evasion_score >= 0 and evasion_score <= 1),
  psnr numeric(6, 2) not null,
  hash_id text not null,
  created_at timestamptz not null default now()
);

create index shield_assets_user_created_idx
  on public.shield_assets (user_id, created_at desc);

alter table public.shield_assets enable row level security;

create policy "shield_assets_select_own"
  on public.shield_assets for select
  to authenticated
  using (auth.uid() = user_id);

create policy "shield_assets_insert_own"
  on public.shield_assets for insert
  to authenticated
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- eKYC verification results
-- ---------------------------------------------------------------------------
create table public.verification_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  verdict text not null check (verdict in ('PASS', 'FAKE', 'INCONCLUSIVE', 'UNVERIFIED')),
  rppg_score numeric(5, 4),
  measured_bpm numeric(5, 1),
  rppg_method text,
  rppg_snr_db numeric(6, 2),
  av_sync_score numeric(5, 4),
  spoken_digits_match boolean,
  recognized_transcript text,
  is_virtual_cam boolean not null default false,
  duration_sec numeric(6, 2),
  challenge_code text,
  video_retained boolean not null default false,
  video_path text,
  hash_id text not null,
  reason text,
  created_at timestamptz not null default now()
);

create index verification_sessions_user_created_idx
  on public.verification_sessions (user_id, created_at desc);

alter table public.verification_sessions enable row level security;

create policy "verification_sessions_select_own"
  on public.verification_sessions for select
  to authenticated
  using (auth.uid() = user_id);

create policy "verification_sessions_insert_own"
  on public.verification_sessions for insert
  to authenticated
  with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- Private Storage buckets
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('shield-images', 'shield-images', false, 20971520, array['image/jpeg', 'image/png', 'image/webp']),
  ('ekyc-videos', 'ekyc-videos', false, 52428800, array['video/mp4', 'video/webm'])
on conflict (id) do nothing;

-- Objects must live under `<auth.uid()>/...`
create policy "shield_images_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'shield-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "shield_images_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'shield-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "shield_images_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'shield-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "shield_images_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'shield-images'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ekyc_videos_select_own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'ekyc-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ekyc_videos_insert_own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'ekyc-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ekyc_videos_update_own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'ekyc-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "ekyc_videos_delete_own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'ekyc-videos'
    and (storage.foldername(name))[1] = auth.uid()::text
  );