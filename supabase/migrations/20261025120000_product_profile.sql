-- What the panel shows for each product besides its name: a logo and a one-line description
-- taken from the product's own site. Filled by the enrichment step; null until then.
alter table public.products
  add column logo_url text,
  add column description text;
