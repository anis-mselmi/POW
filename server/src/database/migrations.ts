export const MIGRATIONS: string[] = [
  `
  create extension if not exists vector;

  create table users (
    id uuid primary key default gen_random_uuid(),
    email text not null,
    name text not null,
    password_hash text not null,
    role text not null check (role in ('engineer', 'company', 'admin')),
    created_at timestamptz not null default now()
  );
  create unique index users_email_uq on users (lower(email));

  create table sessions (
    id_hash text primary key,
    user_id uuid not null references users(id) on delete cascade,
    expires_at timestamptz not null,
    created_at timestamptz not null default now()
  );
  create index sessions_user_idx on sessions (user_id);

  create table companies (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null references users(id) on delete cascade,
    legal_name text not null,
    normalized_name text not null,
    country text not null,
    registration_number text,
    website text not null,
    website_domain text not null,
    email_domain text not null,
    address text not null,
    representative_name text not null,
    representative_role text not null,
    status text not null default 'UNVERIFIED'
      check (status in ('UNVERIFIED', 'PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'MORE_INFORMATION_REQUIRED')),
    verified_at timestamptz,
    verified_by uuid references users(id),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create unique index companies_owner_uq on companies (owner_user_id);
  create index companies_name_idx on companies (normalized_name, country);
  create index companies_domain_idx on companies (website_domain);

  create table company_verification_requests (
    id uuid primary key default gen_random_uuid(),
    company_id uuid not null references companies(id) on delete cascade,
    status text not null check (status in ('PENDING_REVIEW', 'VERIFIED', 'REJECTED', 'MORE_INFORMATION_REQUIRED')),
    submitted_by uuid not null references users(id),
    checks jsonb not null,
    admin_note text,
    reviewed_by uuid references users(id),
    reviewed_at timestamptz,
    created_at timestamptz not null default now()
  );
  create index cvr_company_idx on company_verification_requests (company_id, created_at desc);

  create table company_verification_evidence (
    id uuid primary key default gen_random_uuid(),
    company_id uuid not null references companies(id) on delete cascade,
    request_id uuid references company_verification_requests(id) on delete set null,
    kind text not null,
    file_name text not null,
    mime text not null check (mime in ('application/pdf', 'image/png', 'image/jpeg')),
    size_bytes int not null check (size_bytes > 0),
    sha256 text not null,
    storage_key text not null unique,
    uploaded_by uuid not null references users(id),
    created_at timestamptz not null default now()
  );
  create index cve_company_idx on company_verification_evidence (company_id);

  create table connected_accounts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    provider text not null check (provider in ('github', 'figma', 'linkedin')),
    provider_user_id text not null,
    username text,
    display_name text,
    profile_url text,
    scopes text not null default '',
    status text not null default 'connected' check (status in ('connected', 'expired', 'revoked')),
    metadata jsonb not null default '{}'::jsonb,
    connected_at timestamptz not null default now(),
    last_synced_at timestamptz
  );
  create unique index connected_accounts_user_provider_uq on connected_accounts (user_id, provider);
  create unique index connected_accounts_provider_identity_uq on connected_accounts (provider, provider_user_id);

  create table oauth_tokens (
    connected_account_id uuid primary key references connected_accounts(id) on delete cascade,
    access_token_enc text not null,
    refresh_token_enc text,
    expires_at timestamptz,
    updated_at timestamptz not null default now()
  );

  create table oauth_states (
    state_hash text primary key,
    user_id uuid not null references users(id) on delete cascade,
    provider text not null,
    code_verifier_enc text,
    expires_at timestamptz not null
  );

  create table manual_profile_links (
    user_id uuid not null references users(id) on delete cascade,
    provider text not null,
    url text not null,
    updated_at timestamptz not null default now(),
    primary key (user_id, provider)
  );

  create table engineer_skill_evidence (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    skill text not null,
    source text not null check (source in ('github-repository-language', 'verified-pull-request')),
    evidence_ref text not null,
    created_at timestamptz not null default now()
  );
  create unique index ese_uq on engineer_skill_evidence (user_id, skill, source, evidence_ref);

  create table github_contributions (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    pr_url text not null,
    repo_full_name text not null,
    pr_number int not null,
    challenge_ref text,
    submission_ref text,
    accessible boolean not null,
    author_login text,
    author_id text,
    state text,
    merged boolean,
    merged_at timestamptz,
    review_summary jsonb,
    commit_stats jsonb,
    repo_matches_challenge boolean,
    authorship text not null,
    checked_at timestamptz not null default now()
  );
  create index gh_contrib_url_idx on github_contributions (lower(pr_url));
  create index gh_contrib_user_idx on github_contributions (user_id, checked_at desc);

  create table figma_evidence (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references users(id) on delete cascade,
    file_key text not null,
    challenge_ref text,
    submission_ref text,
    accessible boolean not null,
    file_name text,
    last_touched_at timestamptz,
    version_count int,
    contributor_versions int,
    authorship text not null,
    checked_at timestamptz not null default now()
  );
  create index figma_evidence_key_idx on figma_evidence (file_key);

  create table ai_embeddings (
    content_hash text primary key,
    model text not null,
    task text not null,
    embedding vector(768) not null,
    created_at timestamptz not null default now()
  );

  create table matching_results (
    cache_key text primary key,
    payload jsonb not null,
    created_at timestamptz not null default now()
  );

  create table fraud_flags (
    id uuid primary key default gen_random_uuid(),
    subject_type text not null check (subject_type in ('user', 'company', 'evidence', 'challenge', 'submission')),
    subject_id text not null,
    subject_user_id uuid references users(id) on delete set null,
    rule text not null,
    risk text not null check (risk in ('low', 'medium', 'high')),
    reason text not null,
    evidence jsonb not null default '{}'::jsonb,
    status text not null default 'open' check (status in ('open', 'investigating', 'confirmed', 'dismissed')),
    appeal_text text,
    appealed_at timestamptz,
    resolution_note text,
    reviewed_by uuid references users(id),
    reviewed_at timestamptz,
    created_at timestamptz not null default now()
  );
  create unique index fraud_flags_dedupe_uq on fraud_flags (rule, subject_type, subject_id);

  create table fraud_reports (
    id uuid primary key default gen_random_uuid(),
    reporter_user_id uuid not null references users(id) on delete cascade,
    target_type text not null check (target_type in ('user', 'company', 'challenge', 'submission')),
    target_id text not null,
    reason text not null,
    details text not null,
    status text not null default 'open' check (status in ('open', 'investigating', 'resolved', 'dismissed')),
    resolution_note text,
    created_at timestamptz not null default now()
  );
  create index fraud_reports_target_idx on fraud_reports (target_type, target_id);

  create table admin_reviews (
    id uuid primary key default gen_random_uuid(),
    admin_user_id uuid not null references users(id),
    subject_type text not null,
    subject_id text not null,
    decision text not null,
    note text,
    created_at timestamptz not null default now()
  );

  create table audit_logs (
    id bigint generated always as identity primary key,
    actor_user_id uuid references users(id) on delete set null,
    action text not null,
    subject_type text,
    subject_id text,
    details jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  create index audit_logs_created_idx on audit_logs (created_at desc);
  `,
  `
  -- Private document storage for deployments without a persistent filesystem (e.g. Vercel).
  create table evidence_blobs (
    storage_key text primary key,
    data bytea not null,
    created_at timestamptz not null default now()
  );
  `,
]
