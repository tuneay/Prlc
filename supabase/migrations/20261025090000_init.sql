-- PrLc: launched startups, where they launched, and how to reach them.

create table public.products (
  id bigint generated always as identity primary key,
  -- Dedupe key: bare domain ("acme.com"), or host + path for shared hosts
  -- ("github.com/acme/tool", "apps.apple.com/app/id123").
  key text not null unique,
  name text not null,
  tagline text,
  website text not null,
  launched_at timestamptz,
  status text not null default 'new'
    check (status in ('new', 'contacted', 'replied', 'not_interested', 'skip')),
  notes text,
  contacts_checked_at timestamptz,
  contacts_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index products_launched_at_idx on public.products (launched_at desc nulls last);
create index products_status_idx on public.products (status);
create index products_unchecked_idx on public.products (id) where contacts_checked_at is null;

-- One row per appearance on a launch source. A product launched on both
-- Product Hunt and Show HN has two rows here.
create table public.launches (
  id bigint generated always as identity primary key,
  product_id bigint references public.products (id) on delete set null,
  source text not null check (source in ('producthunt', 'showhn', 'yc')),
  external_id text not null,
  name text not null,
  tagline text,
  url text,
  -- Product website. Null for Product Hunt posts until the /r/p/{id}
  -- redirect is resolved.
  website text,
  resolve_error text,
  author text,
  score integer,
  categories text[] not null default '{}',
  launched_at timestamptz,
  raw jsonb,
  created_at timestamptz not null default now(),
  unique (source, external_id)
);

create index launches_product_idx on public.launches (product_id);
create index launches_unresolved_idx on public.launches (id)
  where website is null and resolve_error is null;
create index launches_unlinked_idx on public.launches (id)
  where product_id is null and website is not null;

create table public.contacts (
  id bigint generated always as identity primary key,
  product_id bigint not null references public.products (id) on delete cascade,
  kind text not null
    check (kind in ('email', 'x', 'linkedin', 'github', 'instagram', 'youtube', 'discord', 'website')),
  value text not null,
  found_on text,
  created_at timestamptz not null default now(),
  unique (product_id, kind, value)
);

create index contacts_product_idx on public.contacts (product_id);

-- archive.org captures of the Product Hunt feed already imported, so the
-- backfill can stop and resume.
create table public.archive_snapshots (
  url text not null,
  captured_at text not null,
  entries integer not null default 0,
  error text,
  processed_at timestamptz not null default now(),
  primary key (url, captured_at)
);

create table public.runs (
  id bigint generated always as identity primary key,
  job text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  stats jsonb,
  error text
);

create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger products_touch_updated_at
  before update on public.products
  for each row execute function public.touch_updated_at();

-- The app talks to Postgres directly. RLS with no policies keeps these
-- tables closed to the public REST API.
alter table public.products enable row level security;
alter table public.launches enable row level security;
alter table public.contacts enable row level security;
alter table public.archive_snapshots enable row level security;
alter table public.runs enable row level security;
