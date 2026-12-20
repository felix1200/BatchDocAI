-- Serialize OCR lease acquisition with batch deletion/cancellation.
-- Both operations lock the same document_jobs row before changing state.

alter table public.document_jobs
  add column if not exists deletion_started_at timestamptz;

create or replace function public.acquire_document_file_ocr_lease(
  p_job_id uuid,
  p_file_id uuid,
  p_user_id uuid
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
  v_updated_id uuid;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'user_required' using errcode = '22023';
  end if;

  -- This row lock is the serialization point shared with deletion/cancellation.
  select * into v_job
  from public.document_jobs
  where id = p_job_id and user_id = p_user_id
  for update;
  if not found or v_job.deletion_started_at is not null or v_job.status <> 'uploaded' then
    return false;
  end if;

  update public.document_files
  set ocr_processing_started_at = now()
  where id = p_file_id
    and job_id = p_job_id
    and user_id = p_user_id
    and (
      ocr_processing_started_at is null
      or ocr_processing_started_at < now() - interval '10 minutes'
    )
  returning id into v_updated_id;

  return v_updated_id is not null;
end;
$$;

create or replace function public.acquire_document_job_deletion_lock(
  p_job_id uuid,
  p_user_id uuid,
  p_uploaded_only boolean default false
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.document_jobs%rowtype;
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'user_required' using errcode = '22023';
  end if;

  select * into v_job
  from public.document_jobs
  where id = p_job_id and user_id = p_user_id
  for update;
  if not found then
    return 'not_found';
  end if;
  if v_job.deletion_started_at is not null then
    return 'already_deleting';
  end if;
  if p_uploaded_only and v_job.status <> 'uploaded' then
    return 'invalid_status';
  end if;
  if not p_uploaded_only and v_job.status in ('queued','processing') then
    return 'processing';
  end if;

  if exists (
    select 1
    from public.document_files f
    where f.job_id = p_job_id
      and f.user_id = p_user_id
      and f.ocr_processing_started_at > now() - interval '10 minutes'
  ) then
    return 'ocr_active';
  end if;

  update public.document_jobs
  set deletion_started_at = now()
  where id = p_job_id and user_id = p_user_id;

  return 'acquired';
end;
$$;

create or replace function public.release_document_job_deletion_lock(
  p_job_id uuid,
  p_user_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_setting('request.jwt.claim.role', true) <> 'service_role' then
    raise exception 'server_only' using errcode = '42501';
  end if;

  update public.document_jobs
  set deletion_started_at = null
  where id = p_job_id and user_id = p_user_id;
end;
$$;

revoke all on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) from public, anon, authenticated;
revoke all on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) from public, anon, authenticated;
revoke all on function public.release_document_job_deletion_lock(uuid,uuid) from public, anon, authenticated;

grant execute on function public.acquire_document_file_ocr_lease(uuid,uuid,uuid) to service_role;
grant execute on function public.acquire_document_job_deletion_lock(uuid,uuid,boolean) to service_role;
grant execute on function public.release_document_job_deletion_lock(uuid,uuid) to service_role;
