-- Outreach on top of the startup list. PrLc serves several of the user's own products (Upvera and later
-- others): each is a campaign with its own pitch, templates and per-startup outreach state. Mail goes out
-- through mailboxes the user connects, and every sent or received email is kept as a message.

create table public.campaigns (
  id bigint generated always as identity primary key,
  name text not null unique,
  website text,
  -- What the product does and why a founder would care; shown while writing.
  pitch text,
  sender_name text,
  archived_at timestamptz,
  created_at timestamptz not null default now()
);

-- One startup in one campaign. Replaces products.status/notes, which only fit a single product.
create table public.outreach (
  id bigint generated always as identity primary key,
  campaign_id bigint not null references public.campaigns (id) on delete cascade,
  product_id bigint not null references public.products (id) on delete cascade,
  contact_email text,
  status text not null default 'new'
    check (status in ('new', 'queued', 'contacted', 'replied', 'not_interested', 'skip', 'bounced')),
  -- The product-specific observation and anything else worth remembering.
  notes text,
  next_step_at timestamptz,
  last_contacted_at timestamptz,
  replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, product_id)
);

create index outreach_campaign_status_idx on public.outreach (campaign_id, status);
create index outreach_product_idx on public.outreach (product_id);
create index outreach_next_step_idx on public.outreach (next_step_at) where next_step_at is not null;

create trigger outreach_touch_updated_at
  before update on public.outreach
  for each row execute function public.touch_updated_at();

create table public.templates (
  id bigint generated always as identity primary key,
  campaign_id bigint not null references public.campaigns (id) on delete cascade,
  name text not null,
  -- 1 = first email, 2 and 3 = follow-ups in the same thread.
  step integer not null default 1 check (step between 1 and 3),
  subject text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index templates_campaign_idx on public.templates (campaign_id, step);

create table public.mailboxes (
  id bigint generated always as identity primary key,
  label text not null,
  from_name text not null,
  from_email text not null unique,
  auth_type text not null default 'password' check (auth_type in ('password', 'oauth_google', 'oauth_microsoft')),
  username text not null,
  -- App password or OAuth refresh token, encrypted with PRLC_SECRET_KEY. Never stored in plain text.
  secret_enc text not null,
  smtp_host text,
  smtp_port integer,
  smtp_secure boolean not null default true,
  imap_host text,
  imap_port integer,
  imap_secure boolean not null default true,
  daily_limit integer not null default 30 check (daily_limit > 0),
  paused boolean not null default false,
  last_synced_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.messages (
  id bigint generated always as identity primary key,
  outreach_id bigint not null references public.outreach (id) on delete cascade,
  mailbox_id bigint references public.mailboxes (id) on delete set null,
  direction text not null check (direction in ('out', 'in')),
  status text not null check (status in ('draft', 'scheduled', 'sent', 'failed', 'received', 'bounced')),
  step integer check (step between 1 and 3),
  from_email text not null,
  to_email text not null,
  subject text not null,
  body_text text not null,
  -- RFC 5322 Message-ID / In-Reply-To, used to thread follow-ups and match replies.
  message_id text unique,
  in_reply_to text,
  scheduled_at timestamptz,
  sent_at timestamptz,
  received_at timestamptz,
  error text,
  created_at timestamptz not null default now()
);

create index messages_outreach_idx on public.messages (outreach_id, created_at);
create index messages_in_reply_to_idx on public.messages (in_reply_to) where in_reply_to is not null;
create index messages_due_idx on public.messages (scheduled_at) where status = 'scheduled';

-- Addresses never to email again, across every campaign.
create table public.suppressions (
  email text primary key check (email = lower(email)),
  reason text not null check (reason in ('unsubscribed', 'replied_no', 'bounced', 'manual')),
  created_at timestamptz not null default now()
);

-- Who to reach first. Filled by the scoring step; higher is better.
alter table public.products
  add column priority_score real,
  add column priority_reasons text[] not null default '{}';

create index products_priority_idx on public.products (priority_score desc nulls last);

alter table public.campaigns enable row level security;
alter table public.outreach enable row level security;
alter table public.templates enable row level security;
alter table public.mailboxes enable row level security;
alter table public.messages enable row level security;
alter table public.suppressions enable row level security;
