-- Whether the product's site links a pricing page or a checkout (Stripe, Gumroad, Lemon Squeezy, Paddle), read
-- from the home page during the contact crawl. A product that charges is run as a business, which the priority
-- score (src/scoring) counts. Null until the site is crawled with this check.
alter table public.products
  add column if not exists has_pricing boolean;
