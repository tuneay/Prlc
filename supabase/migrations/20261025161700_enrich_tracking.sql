-- Which version of the contact crawl last checked a product (null: the first crawl, or a check that had to
-- skip a lookup). `enrich --retry-missing` re-checks products without an email once per crawl version,
-- so a better crawl gets one more try at them without looping on the same failures.
-- profile_checked_at: when logo_url and description were last looked for, so `enrich --profiles` can fill
-- them for products checked before they were recorded.
alter table public.products
  add column contacts_version smallint,
  add column profile_checked_at timestamptz;
