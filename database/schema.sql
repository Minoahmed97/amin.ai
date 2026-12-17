create extension if not exists pgcrypto;

create table if not exists cases (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  summary text not null default '',
  facts text not null default '',
  requests text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists case_files (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references cases(id) on delete cascade,
  original_name text not null,
  mime_type text not null,
  byte_size bigint not null default 0,
  blob_pathname text not null unique,
  extracted_text text not null default '',
  extraction_status text not null default 'pending'
    check (extraction_status in ('pending','processing','completed','failed')),
  created_at timestamptz not null default now()
);

create table if not exists legal_jobs (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references cases(id) on delete set null,
  job_type text not null check (job_type in ('deconstruct','draft','extract','chat')),
  source_mode text not null check (source_mode in ('free','deconstruct','files','chat')),
  status text not null default 'queued'
    check (status in ('queued','running','waiting','completed','partial','failed','cancelled')),
  input_payload jsonb not null default '{}'::jsonb,
  result_text text not null default '',
  progress jsonb not null default '{}'::jsonb,
  workflow_run_id text,
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists legal_jobs_status_created_idx on legal_jobs(status, created_at);
create index if not exists legal_jobs_case_created_idx on legal_jobs(case_id, created_at desc);
create index if not exists case_files_case_created_idx on case_files(case_id, created_at desc);

create table if not exists legal_documents (
  id uuid primary key default gen_random_uuid(),
  case_id uuid references cases(id) on delete set null,
  job_id uuid references legal_jobs(id) on delete set null,
  title text not null,
  document_type text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create table if not exists writing_templates (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  original_name text not null,
  blob_pathname text not null,
  style_profile jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint_hash text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists legal_job_events (
  id bigserial primary key,
  job_id uuid not null references legal_jobs(id) on delete cascade,
  event_type text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists legal_job_events_job_created_idx on legal_job_events(job_id, created_at);
