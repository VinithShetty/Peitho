-- =====================================================================
-- Peitho — M0 + M1 schema (Supabase / Postgres)
-- Run once on a fresh project (Supabase SQL editor or `supabase db push`).
-- Only needed for LIVE mode; the default zero-setup mock mode uses an
-- in-memory store and never touches this schema.
--
-- Enums are text + CHECK (not pg ENUM types) so adding a value later is a
-- trivial, transactional ALTER. Money is numeric (never float). Every table
-- is owner-scoped by RLS on user_id.
-- =====================================================================
create extension if not exists pgcrypto;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end; $$;

-- ---------------------------------------------------------------------
-- profiles (1:1 mirror of auth.users)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text,
  display_name  text,
  plan          text not null default 'free' check (plan in ('free','pro','team')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create or replace trigger trg_profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------
-- briefs (untrusted user input)
-- ---------------------------------------------------------------------
create table if not exists public.briefs (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references public.profiles(id) on delete cascade,
  product            text not null check (char_length(product)  between 1 and 400),
  offer              text not null check (char_length(offer)    between 1 and 400),
  audience           text not null check (char_length(audience) between 1 and 400),
  brand_voice_preset text not null default 'bold'
                       check (brand_voice_preset in ('bold','friendly','premium','playful')),
  brand_voice_note   text check (brand_voice_note is null or char_length(brand_voice_note) <= 600),
  platform           text not null
                       check (platform in ('facebook','instagram','google_search','linkedin')),
  variant_count      smallint not null default 4 check (variant_count between 3 and 6),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create or replace trigger trg_briefs_touch before update on public.briefs
  for each row execute function public.touch_updated_at();
create index if not exists ix_briefs_user_created on public.briefs (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- generations (one batch per generate call; idempotency lives here)
-- ---------------------------------------------------------------------
create table if not exists public.generations (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id) on delete cascade,
  brief_id         uuid not null references public.briefs(id)   on delete cascade,
  idempotency_key  text not null check (char_length(idempotency_key) between 8 and 128),
  status           text not null default 'pending'
                     check (status in ('pending','streaming','complete','failed','partial')),
  provider         text not null default 'ollama'
                     check (provider in ('ollama','mock','openai','anthropic')),
  model            text not null,
  requested_count  smallint not null check (requested_count between 3 and 6),
  total_cost_usd   numeric(12,6) not null default 0 check (total_cost_usd >= 0),
  total_latency_ms integer       not null default 0 check (total_latency_ms >= 0),
  error_code       text,
  error_message    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint uq_generations_user_idem unique (user_id, idempotency_key)
);
create or replace trigger trg_generations_touch before update on public.generations
  for each row execute function public.touch_updated_at();
create index if not exists ix_generations_user_created on public.generations (user_id, created_at desc);
create index if not exists ix_generations_brief on public.generations (brief_id);

-- ---------------------------------------------------------------------
-- variants (N per generation; the scored / rankable unit)
-- ---------------------------------------------------------------------
create table if not exists public.variants (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references public.profiles(id)    on delete cascade,
  generation_id    uuid not null references public.generations(id) on delete cascade,
  slot             smallint not null check (slot >= 0),
  headline         text,
  body             text,
  scores           jsonb,                       -- StoredScores (per-dim {score,rationale} + overall + flags)
  composite_score  numeric(6,3) check (composite_score is null or (composite_score between 0 and 100)),
  score_rationale  text,
  status           text not null default 'generated'
                     check (status in ('generated','scoring','scored','edited','failed')),
  is_shipped       boolean not null default false,
  cost_usd         numeric(12,6) not null default 0 check (cost_usd >= 0),
  latency_ms       integer       not null default 0 check (latency_ms >= 0),
  image_url        text,                         -- dormant (M2)
  image_status     text not null default 'none' check (image_status in ('none','pending','ready','failed')),
  error_code       text,
  error_message    text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint uq_variants_gen_slot unique (generation_id, slot)
);
create or replace trigger trg_variants_touch before update on public.variants
  for each row execute function public.touch_updated_at();
create index if not exists ix_variants_generation on public.variants (generation_id);
create index if not exists ix_variants_gen_rank
  on public.variants (generation_id, composite_score desc nulls last);
create index if not exists ix_variants_user_shipped on public.variants (user_id) where is_shipped;

-- ---------------------------------------------------------------------
-- usage_events (append-only billing/audit ledger; one row per LLM call)
-- ---------------------------------------------------------------------
create table if not exists public.usage_events (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  generation_id uuid references public.generations(id) on delete set null,
  variant_id    uuid references public.variants(id)    on delete set null,
  kind          text not null check (kind in ('generate','score','image')),
  provider      text not null default 'ollama'
                  check (provider in ('ollama','mock','openai','anthropic')),
  model         text not null,
  tokens_in     integer not null default 0 check (tokens_in  >= 0),
  tokens_out    integer not null default 0 check (tokens_out >= 0),
  cost_usd      numeric(12,6) not null default 0 check (cost_usd >= 0),
  latency_ms    integer not null default 0 check (latency_ms >= 0),
  ok            boolean not null default true,
  error_code    text,
  created_at    timestamptz not null default now()
);
create index if not exists ix_usage_user_created on public.usage_events (user_id, created_at desc);

-- ---------------------------------------------------------------------
-- Auto-provision a profiles row on signup
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email,
          coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'))
  on conflict (id) do nothing;
  return new;
end; $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Row-Level Security — owner-scoped everywhere
-- ---------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.briefs       enable row level security;
alter table public.generations  enable row level security;
alter table public.variants     enable row level security;
alter table public.usage_events enable row level security;

-- drop-if-exists so this migration is safe to re-run (Postgres has no
-- `create or replace policy`).
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles for select using (auth.uid() = id);
drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles for insert with check (auth.uid() = id);
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists briefs_own on public.briefs;
create policy briefs_own on public.briefs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists generations_own on public.generations;
create policy generations_own on public.generations for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists variants_own on public.variants;
create policy variants_own on public.variants for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists usage_select_own on public.usage_events;
create policy usage_select_own on public.usage_events for select using (auth.uid() = user_id);
drop policy if exists usage_insert_own on public.usage_events;
create policy usage_insert_own on public.usage_events for insert with check (auth.uid() = user_id);
-- usage_events is append-only: no update/delete policy.

-- ---------------------------------------------------------------------
-- Atomic single-winner ship: set is_shipped=true on the target and false on all
-- siblings in ONE update, so concurrent ships can't leave two winners. SECURITY
-- INVOKER → RLS still applies (a user can only affect their own rows).
-- ---------------------------------------------------------------------
create or replace function public.ship_variant(p_variant uuid)
returns void language plpgsql security invoker as $$
declare v_gen uuid;
begin
  select generation_id into v_gen from public.variants where id = p_variant;
  if v_gen is null then raise exception 'variant not found'; end if;
  update public.variants set is_shipped = (id = p_variant) where generation_id = v_gen;
end; $$;
