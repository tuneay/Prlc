-- Launches whose link isn't a product site of its own (a GitHub repo, a free *.vercel.app subdomain,
-- a YouTube video...). They stay here, unlinked and marked, so they aren't linked again and can be
-- restored if the rules in src/lib/urls.ts change.
alter table public.launches
  add column skip_reason text,
  -- The link the source gave, when website was replaced by the product's own homepage
  -- (the homepage a GitHub repo declares, or a matching link in the Show HN post).
  add column original_website text,
  -- When we last looked for such a homepage; null until tried.
  add column homepage_checked_at timestamptz;

drop index public.launches_unlinked_idx;
create index launches_unlinked_idx on public.launches (id)
  where product_id is null and website is not null and skip_reason is null;
create index launches_skipped_idx on public.launches (skip_reason) where skip_reason is not null;
