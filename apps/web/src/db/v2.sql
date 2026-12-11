-- CodeOrbit V2. Apply through reviewed migration tooling, never from a public route.
-- Firebase IDs are verified by the API; tables and RPCs are SERVICE ROLE ONLY.
begin;
create extension if not exists pgcrypto;
create table if not exists v2_profiles (
 user_id text primary key, handle text unique, adult_confirmed boolean not null default false,
 peer_consent boolean not null default false, recruiter_consent boolean not null default false,
 consent_version text not null, consent_at timestamptz not null default now(), deleted_at timestamptz,
 graduation_year integer, location text, ctc_band text, created_at timestamptz not null default now()
);
create table if not exists v2_jobs (
 id uuid primary key default gen_random_uuid(), owner text not null, kind text not null,
 cache_key text not null, status text not null check(status in ('pending','complete','failed','cancelled')),
 result jsonb, created_at timestamptz not null default now(), completed_at timestamptz,
 unique(owner,kind,cache_key)
);
create table if not exists v2_submissions (
 id uuid primary key default gen_random_uuid(), user_id text not null, problem_id text not null,
 language text not null, status text not null, passed boolean not null, source_hash text not null,
 judged_at timestamptz not null default now()
);
create table if not exists v2_projects (
 id uuid primary key default gen_random_uuid(), user_id text not null, repo text not null, commit_sha text,
 status text not null default 'pending', evidence jsonb not null default '{}', created_at timestamptz not null default now()
);
create table if not exists v2_drives (
 id uuid primary key default gen_random_uuid(), owner text not null,title text not null,kind text not null,
 starts_at timestamptz not null, ends_at timestamptz not null, invite uuid unique not null default gen_random_uuid(),
 referrer text,created_at timestamptz not null default now(),check(ends_at=starts_at+interval '90 minutes')
);
create table if not exists v2_drive_members (drive_id uuid references v2_drives(id) on delete cascade,user_id text,joined_at timestamptz default now(),primary key(drive_id,user_id));
create table if not exists v2_orders (id uuid primary key default gen_random_uuid(),user_id text not null,plan_id text not null,amount integer not null check(amount>0),currency text not null default 'INR',provider_order text unique,provider_payment text unique,status text not null default 'pending',created_at timestamptz default now());
create table if not exists v2_grants (id uuid primary key default gen_random_uuid(),user_id text not null,plan_id text not null,order_id uuid unique references v2_orders(id),units integer not null check(units>=0),reserved integer not null default 0 check(reserved>=0),consumed integer not null default 0 check(consumed>=0),expires_at timestamptz not null,revoked_at timestamptz,check(reserved+consumed<=units));
create table if not exists v2_payment_events (id text primary key,received_at timestamptz default now());
create table if not exists v2_organizations (id uuid primary key default gen_random_uuid(),name text not null,verified boolean not null default false);
create table if not exists v2_memberships (org_id uuid references v2_organizations(id),user_id text,role text not null,primary key(org_id,user_id));
create table if not exists v2_intros (id uuid primary key default gen_random_uuid(),org_id uuid references v2_organizations(id),job_id uuid references v2_jobs(id),candidate_id text not null,grant_id uuid references v2_grants(id),status text not null default 'pending',created_at timestamptz default now(),expires_at timestamptz not null,unique(org_id,job_id,candidate_id));
create table if not exists v2_credit_events(id uuid primary key default gen_random_uuid(),intro_id uuid references v2_intros(id),grant_id uuid references v2_grants(id),kind text not null,idempotency_key text unique,created_at timestamptz default now());
create table if not exists v2_concierge(id uuid primary key default gen_random_uuid(),user_id text not null,job_id uuid references v2_jobs(id),status text not null default 'requested',assigned_to text,created_at timestamptz default now());
create table if not exists v2_security_log(id uuid primary key default gen_random_uuid(),subject_hash text not null,event text not null,created_at timestamptz default now(),expires_at timestamptz default now()+interval '1 year');
create table if not exists v2_erasure_jobs(id uuid primary key default gen_random_uuid(),subject_hash text not null,status text not null default 'provider_cleanup_pending',created_at timestamptz default now());
-- Meter, private cache and idempotency share an actor lock. Failed jobs release capacity.
create or replace function v2_reserve_job(p_owner text,p_kind text,p_key text,p_limit integer) returns jsonb language plpgsql security definer set search_path=public as $$
declare j v2_jobs; n integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_owner||':'||p_kind,0));
 select * into j from v2_jobs where owner=p_owner and kind=p_kind and cache_key=p_key;
 if found and j.status in ('complete','pending') then return to_jsonb(j)||jsonb_build_object('acquired',false);end if;
 select count(*) into n from v2_jobs where owner=p_owner and kind=p_kind and status in ('pending','complete');
 if n>=p_limit then raise exception 'allowance_exhausted' using errcode='P0001';end if;
 insert into v2_jobs(owner,kind,cache_key,status) values(p_owner,p_kind,p_key,'pending') on conflict(owner,kind,cache_key) do update set status='pending',created_at=now() returning * into j;
 return to_jsonb(j)||jsonb_build_object('acquired',true);
end $$;
create or replace function v2_finish_job(p_owner text,p_id uuid,p_result jsonb,p_success boolean) returns void language plpgsql security definer set search_path=public as $$
begin update v2_jobs set status=case when p_success then 'complete' else 'failed' end,result=case when p_success then p_result else null end,completed_at=now() where id=p_id and owner=p_owner and status='pending'; if not found then raise exception 'job_not_pending';end if;end $$;
create or replace function v2_capture_payment(p_event text,p_order text,p_payment text,p_amount integer,p_currency text) returns void language plpgsql security definer set search_path=public as $$
declare o v2_orders; d integer; u integer;
begin
 select * into o from v2_orders where provider_order=p_order for update;
 if not found or o.amount<>p_amount or p_currency<>'INR' then raise exception 'payment_mismatch';end if;
 if o.status='captured' then if o.provider_payment<>p_payment then raise exception 'payment_identity_mismatch';end if;return;end if;
 if o.status<>'pending' then raise exception 'invalid_payment_transition';end if;
 d=case o.plan_id when 'roast-pro' then 30 when 'sprint-30' then 30 when 'season-120' then 120 when 'recruiter-starter-15' then 60 when 'recruiter-growth-60' then 30 else null end;
 u=case o.plan_id when 'recruiter-starter-15' then 15 when 'recruiter-growth-60' then 60 else 1 end;
 if d is null then raise exception 'unknown_plan';end if;
 update v2_orders set provider_payment=p_payment,status='captured' where id=o.id;
 insert into v2_grants(user_id,plan_id,order_id,units,expires_at) values(o.user_id,o.plan_id,o.id,u,now()+make_interval(days=>d));
 insert into v2_payment_events(id) values(p_event) on conflict do nothing;
end $$;
create or replace function v2_refund_payment(p_payment text,p_event text) returns void language plpgsql security definer set search_path=public as $$
declare oid uuid;
begin select id into oid from v2_orders where provider_payment=p_payment for update;if oid is null then raise exception 'payment_missing';end if;
 update v2_orders set status='refunded' where id=oid;update v2_grants set revoked_at=now() where order_id=oid;
 update v2_intros set status='revoked' where grant_id in(select id from v2_grants where order_id=oid) and status in('pending','accepted');
 insert into v2_payment_events(id) values(p_event) on conflict do nothing;end $$;
create or replace function v2_erase(p_user text,p_hash text) returns uuid language plpgsql security definer set search_path=public as $$
declare eid uuid;
begin
 update v2_profiles set peer_consent=false,recruiter_consent=false,deleted_at=now(),handle=null where user_id=p_user;
 update v2_intros set status='revoked' where candidate_id=p_user;
 delete from v2_projects where user_id=p_user;delete from v2_submissions where user_id=p_user;delete from v2_drive_members where user_id=p_user;
 delete from v2_drives where owner=p_user;
 delete from v2_concierge where user_id=p_user;
 -- Remove result payloads while retaining request IDs required by pending billing/intro reconciliation.
 update v2_jobs set status='cancelled',result=null,cache_key=encode(gen_random_bytes(20),'hex'),owner='erased:'||p_hash where owner='user:'||p_user;
 delete from v2_memberships where user_id=p_user;
 insert into v2_security_log(subject_hash,event) values(p_hash,'erasure_requested');
 insert into v2_erasure_jobs(subject_hash) values(p_hash) returning id into eid;return eid;
end $$;
do $$ declare t text; begin
 foreach t in array array['profiles','jobs','submissions','projects','drives','drive_members','orders','grants','payment_events','organizations','memberships','intros','credit_events','concierge','security_log','erasure_jobs'] loop
 execute format('alter table v2_%I enable row level security',t);
 execute format('revoke all on v2_%I from anon, authenticated',t);
 execute format('grant all on v2_%I to service_role',t);
 end loop;
end $$;
revoke all on function v2_reserve_job(text,text,text,integer),v2_finish_job(text,uuid,jsonb,boolean),v2_capture_payment(text,text,text,integer,text),v2_refund_payment(text,text),v2_erase(text,text) from public,anon,authenticated;
grant execute on function v2_reserve_job(text,text,text,integer),v2_finish_job(text,uuid,jsonb,boolean),v2_capture_payment(text,text,text,integer,text),v2_refund_payment(text,text),v2_erase(text,text) to service_role;
commit;


-- ============================================================================
-- CodeOrbit V2 Complete Relational & Transactional Extensions (Loop 1)
-- ============================================================================
begin;

alter table if exists v2_profiles
  add column if not exists bonus_roasts integer not null default 0 check (bonus_roasts >= 0),
  add column if not exists referred_by text,
  add column if not exists target_role text,
  add column if not exists headline text,
  add column if not exists skills text[] not null default '{}';

alter table if exists v2_projects
  add column if not exists score_contribution integer not null default 0 check (score_contribution between 0 and 10),
  add column if not exists score_hygiene integer not null default 0 check (score_hygiene between 0 and 10),
  add column if not exists score_architecture integer not null default 0 check (score_architecture between 0 and 10),
  add column if not exists score_defense integer not null default 0 check (score_defense between 0 and 10),
  add column if not exists demo_url text,
  add column if not exists demo_live boolean not null default false,
  add column if not exists digest text,
  add column if not exists defense_questions jsonb not null default '[]',
  add column if not exists defense_answers jsonb not null default '[]',
  add column if not exists defense_eval jsonb not null default '{}',
  add column if not exists updated_at timestamptz not null default now();

alter table if exists v2_intros
  alter column job_id drop not null;

alter table if exists v2_intros
  add column if not exists role_title text,
  add column if not exists note text,
  add column if not exists revealed_contact text,
  add column if not exists decided_at timestamptz;

create table if not exists v2_ip_buckets (
  ip_hash text not null,
  bucket_key text not null,
  hits integer not null default 1,
  window_ends_at timestamptz not null,
  primary key (ip_hash, bucket_key)
);

create table if not exists v2_referrals (
  id uuid primary key default gen_random_uuid(),
  referrer_uid text not null,
  callee_uid text not null unique,
  ref_handle text not null,
  qualified boolean not null default false,
  credited boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists v2_project_evidences (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references v2_projects(id) on delete cascade,
  user_id text not null,
  stage text not null,
  passed boolean not null,
  findings jsonb not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists v2_project_defenses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null unique references v2_projects(id) on delete cascade,
  user_id text not null,
  questions jsonb not null default '[]',
  answers jsonb not null default '[]',
  score integer not null default 0 check (score between 0 and 10),
  digest text,
  evaluated_at timestamptz not null default now()
);

create table if not exists v2_scenario_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  scenario_id text not null,
  highest_level integer not null default 0 check (highest_level between 0 and 4),
  passed_levels integer[] not null default '{}',
  score integer not null default 0 check (score between 0 and 15),
  last_code_hash text,
  updated_at timestamptz not null default now(),
  unique (user_id, scenario_id)
);

create table if not exists v2_ai_cache (
  cache_key text primary key,
  kind text not null,
  payload jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists v2_search_profiles (
  user_id text primary key,
  handle text unique not null,
  target_role text not null default 'Software Engineer',
  headline text not null default '',
  skills text[] not null default '{}',
  readiness_total integer,
  dsa_score integer not null default 0,
  project_score integer not null default 0,
  resume_score integer not null default 0,
  project_digest text not null default '',
  demo_live boolean not null default false,
  search_tsv tsvector,
  updated_at timestamptz not null default now()
);

create index if not exists idx_v2_search_tsv on v2_search_profiles using gin (search_tsv);
create index if not exists idx_v2_search_readiness on v2_search_profiles (readiness_total desc);

create or replace function v2_hit_ip_bucket(
  p_ip_hash text,
  p_bucket text,
  p_window_secs integer,
  p_limit integer
) returns boolean language plpgsql security definer set search_path = public as $$
declare b v2_ip_buckets;
begin
  perform pg_advisory_xact_lock(hashtextextended('ip:' || p_ip_hash || ':' || p_bucket, 0));
  select * into b from v2_ip_buckets where ip_hash = p_ip_hash and bucket_key = p_bucket;
  if not found or b.window_ends_at < now() then
    insert into v2_ip_buckets(ip_hash, bucket_key, hits, window_ends_at)
    values (p_ip_hash, p_bucket, 1, now() + make_interval(secs => p_window_secs))
    on conflict (ip_hash, bucket_key)
    do update set hits = 1, window_ends_at = now() + make_interval(secs => p_window_secs);
    return true;
  end if;
  if b.hits >= p_limit then
    return false;
  end if;
  update v2_ip_buckets set hits = hits + 1 where ip_hash = p_ip_hash and bucket_key = p_bucket;
  return true;
end $$;

create or replace function v2_claim_referral(
  p_callee text,
  p_ref_handle text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare ref_uid text;
declare q_count integer;
begin
  select user_id into ref_uid from v2_profiles
  where handle = p_ref_handle and deleted_at is null limit 1;
  if ref_uid is null or ref_uid = p_callee then
    return jsonb_build_object('claimed', false, 'reason', 'invalid_referrer');
  end if;

  insert into v2_referrals(referrer_uid, callee_uid, ref_handle, qualified)
  values (ref_uid, p_callee, p_ref_handle, true)
  on conflict (callee_uid) do update set qualified = true;

  update v2_profiles set referred_by = p_ref_handle where user_id = p_callee and referred_by is null;

  select count(*) into q_count from v2_referrals
  where referrer_uid = ref_uid and qualified = true and credited = false;

  if q_count >= 2 then
    update v2_referrals set credited = true
    where id in (
      select id from v2_referrals
      where referrer_uid = ref_uid and qualified = true and credited = false
      order by created_at asc
      limit 2
    );
    update v2_profiles set bonus_roasts = bonus_roasts + 1 where user_id = ref_uid;
    return jsonb_build_object('claimed', true, 'bonusGranted', true, 'referrerUid', ref_uid);
  end if;

  return jsonb_build_object('claimed', true, 'bonusGranted', false, 'pendingTowardNextBonus', q_count);
end $$;

create or replace function v2_expire_intros() returns integer language plpgsql security definer set search_path = public as $$
declare expired_row record;
declare n integer := 0;
begin
  for expired_row in
    select id, grant_id from v2_intros
    where status = 'pending' and expires_at < now()
    for update skip locked
  loop
    update v2_intros set status = 'expired', decided_at = now() where id = expired_row.id;
    update v2_grants set reserved = greatest(0, reserved - 1) where id = expired_row.grant_id;
    insert into v2_credit_events(intro_id, grant_id, kind, idempotency_key)
    values (expired_row.id, expired_row.grant_id, 'expired_release', 'exp:' || expired_row.id::text)
    on conflict (idempotency_key) do nothing;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function v2_request_intro(
  p_org_id uuid,
  p_recruiter_uid text,
  p_candidate_id text,
  p_job_id uuid,
  p_role_title text,
  p_note text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare g v2_grants;
declare cand v2_profiles;
declare new_intro v2_intros;
begin
  perform pg_advisory_xact_lock(hashtextextended('grant:' || p_recruiter_uid, 0));
  perform v2_expire_intros();

  if not exists (select 1 from v2_memberships where org_id = p_org_id and user_id = p_recruiter_uid) then
    raise exception 'recruiter_membership_required' using errcode = 'P0001';
  end if;

  select * into cand from v2_profiles
  where user_id = p_candidate_id and recruiter_consent = true and adult_confirmed = true and deleted_at is null;
  if not found then
    raise exception 'candidate_not_opted_in' using errcode = 'P0001';
  end if;

  if exists (select 1 from v2_intros where org_id = p_org_id and candidate_id = p_candidate_id and status in ('pending', 'accepted')) then
    raise exception 'intro_already_active' using errcode = 'P0001';
  end if;

  select * into g from v2_grants
  where user_id = p_recruiter_uid
    and plan_id in ('recruiter-starter-15', 'recruiter-growth-60')
    and revoked_at is null
    and expires_at > now()
    and (reserved + consumed) < units
  order by expires_at asc
  limit 1
  for update;

  if not found then
    raise exception 'no_intro_credits' using errcode = 'P0001';
  end if;

  update v2_grants set reserved = reserved + 1 where id = g.id;

  insert into v2_intros(org_id, job_id, candidate_id, grant_id, status, role_title, note, expires_at)
  values (p_org_id, p_job_id, p_candidate_id, g.id, 'pending', p_role_title, p_note, now() + interval '7 days')
  returning * into new_intro;

  insert into v2_credit_events(intro_id, grant_id, kind, idempotency_key)
  values (new_intro.id, g.id, 'reserved', 'res:' || new_intro.id::text)
  on conflict (idempotency_key) do nothing;

  return to_jsonb(new_intro);
end $$;

create or replace function v2_resolve_intro(
  p_intro_id uuid,
  p_candidate_id text,
  p_decision text,
  p_contact text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare i v2_intros;
begin
  select * into i from v2_intros where id = p_intro_id and candidate_id = p_candidate_id for update;
  if not found then
    raise exception 'intro_not_found' using errcode = 'P0001';
  end if;
  if i.status <> 'pending' then
    raise exception 'intro_already_resolved' using errcode = 'P0001';
  end if;
  if i.expires_at < now() then
    perform v2_expire_intros();
    raise exception 'intro_expired' using errcode = 'P0001';
  end if;

  if p_decision = 'accept' then
    update v2_intros set status = 'accepted', revealed_contact = p_contact, decided_at = now() where id = i.id returning * into i;
    update v2_grants set reserved = greatest(0, reserved - 1), consumed = consumed + 1 where id = i.grant_id;
    insert into v2_credit_events(intro_id, grant_id, kind, idempotency_key)
    values (i.id, i.grant_id, 'consumed', 'acc:' || i.id::text)
    on conflict (idempotency_key) do nothing;
  elsif p_decision = 'decline' then
    update v2_intros set status = 'declined', decided_at = now() where id = i.id returning * into i;
    update v2_grants set reserved = greatest(0, reserved - 1) where id = i.grant_id;
    insert into v2_credit_events(intro_id, grant_id, kind, idempotency_key)
    values (i.id, i.grant_id, 'declined_release', 'dec:' || i.id::text)
    on conflict (idempotency_key) do nothing;
  else
    raise exception 'invalid_decision' using errcode = 'P0001';
  end if;

  return to_jsonb(i);
end $$;

create or replace function v2_erase(p_user text, p_hash text) returns uuid language plpgsql security definer set search_path = public as $$
declare eid uuid;
begin
  update v2_profiles set peer_consent = false, recruiter_consent = false, deleted_at = now(), handle = null, target_role = null, headline = null, skills = '{}' where user_id = p_user;
  update v2_intros set status = 'revoked', revealed_contact = null where candidate_id = p_user;
  delete from v2_search_profiles where user_id = p_user;
  delete from v2_project_evidences where user_id = p_user;
  delete from v2_project_defenses where user_id = p_user;
  delete from v2_projects where user_id = p_user;
  delete from v2_scenario_attempts where user_id = p_user;
  delete from v2_submissions where user_id = p_user;
  delete from v2_drive_members where user_id = p_user;
  delete from v2_drives where owner = p_user;
  delete from v2_concierge where user_id = p_user;
  delete from v2_referrals where referrer_uid = p_user or callee_uid = p_user;
  update v2_jobs set status = 'cancelled', result = null, cache_key = encode(gen_random_bytes(20), 'hex'), owner = 'erased:' || p_hash where owner = 'user:' || p_user;
  delete from v2_memberships where user_id = p_user;
  insert into v2_security_log(subject_hash, event) values (p_hash, 'erasure_requested');
  insert into v2_erasure_jobs(subject_hash) values (p_hash) returning id into eid;
  return eid;
end $$;

do $$ declare t text; begin
  foreach t in array array['ip_buckets','referrals','project_evidences','project_defenses','scenario_attempts','ai_cache','search_profiles'] loop
    execute format('alter table v2_%I enable row level security', t);
    execute format('revoke all on v2_%I from anon, authenticated', t);
    execute format('grant all on v2_%I to service_role', t);
  end loop;
end $$;

revoke all on function v2_hit_ip_bucket(text,text,integer,integer),v2_claim_referral(text,text),v2_expire_intros(),v2_request_intro(uuid,text,text,uuid,text,text),v2_resolve_intro(uuid,text,text,text),v2_erase(text,text) from public,anon,authenticated;
grant execute on function v2_hit_ip_bucket(text,text,integer,integer),v2_claim_referral(text,text),v2_expire_intros(),v2_request_intro(uuid,text,text,uuid,text,text),v2_resolve_intro(uuid,text,text,text),v2_erase(text,text) to service_role;

commit;

-- ============================================================================
-- V2 Capture Unit Alignment & Hybrid Search TSV Trigger (Loop 1)
-- ============================================================================
begin;

create or replace function v2_capture_payment(p_event text,p_order text,p_payment text,p_amount integer,p_currency text) returns void language plpgsql security definer set search_path=public as $$
declare o v2_orders; d integer; u integer;
begin
 select * into o from v2_orders where provider_order=p_order for update;
 if not found or o.amount<>p_amount or p_currency<>'INR' then raise exception 'payment_mismatch';end if;
 if o.status='captured' then if o.provider_payment<>p_payment then raise exception 'payment_identity_mismatch';end if;return;end if;
 if o.status<>'pending' then raise exception 'invalid_payment_transition';end if;
 d=case o.plan_id when 'roast-pro' then 30 when 'ats-pro' then 30 when 'placement-pro' then 60 when 'sprint-30' then 30 when 'season-120' then 120 when 'recruiter-starter-15' then 60 when 'recruiter-growth-60' then 30 else null end;
 u=case o.plan_id when 'roast-pro' then 10 when 'ats-pro' then 10 when 'placement-pro' then 10 when 'recruiter-starter-15' then 15 when 'recruiter-growth-60' then 60 else 1 end;
 if d is null then raise exception 'unknown_plan';end if;
 update v2_orders set provider_payment=p_payment,status='captured' where id=o.id;
 insert into v2_grants(user_id,plan_id,order_id,units,expires_at) values(o.user_id,o.plan_id,o.id,u,now()+make_interval(days=>d));
 insert into v2_payment_events(id) values(p_event) on conflict do nothing;
end $$;

create or replace function v2_refresh_search_tsv() returns trigger language plpgsql as $$
begin
  new.search_tsv := to_tsvector(
    'english',
    coalesce(new.target_role, '') || ' ' ||
    coalesce(new.headline, '') || ' ' ||
    array_to_string(coalesce(new.skills, '{}'), ' ') || ' ' ||
    coalesce(new.project_digest, '')
  );
  return new;
end $$;

drop trigger if exists trg_v2_search_tsv on v2_search_profiles;
create trigger trg_v2_search_tsv
before insert or update on v2_search_profiles
for each row execute function v2_refresh_search_tsv();

revoke all on function v2_capture_payment(text,text,text,integer,text) from public,anon,authenticated;
grant execute on function v2_capture_payment(text,text,text,integer,text) to service_role;

commit;
