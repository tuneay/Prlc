-- Sending and reply sync on top of the outreach tables. Only adds columns and indexes.

alter table public.messages
  -- The template an outgoing email started from, so reply rates can be compared per template.
  add column template_id bigint references public.templates (id) on delete set null,
  -- What an incoming email is: a real reply, an out-of-office, a "no thanks / unsubscribe", or a bounce report.
  add column classification text check (classification in ('reply', 'auto_reply', 'opt_out', 'bounce')),
  -- When the user dealt with an incoming email (looked at it, or confirmed / dismissed a suppression).
  add column handled_at timestamptz;

-- One outgoing email per step of an outreach. A failed send is retried on the same row.
create unique index messages_outreach_step_out_idx on public.messages (outreach_id, step) where direction = 'out';
create index messages_inbox_idx on public.messages (received_at desc) where direction = 'in';
create index messages_sent_at_idx on public.messages (mailbox_id, sent_at) where direction = 'out' and sent_at is not null;

alter table public.mailboxes
  -- Where the last IMAP sync stopped in INBOX. A new uidvalidity means the server renumbered: start over.
  add column imap_uidvalidity bigint,
  add column imap_last_uid bigint,
  -- The last connection, login or sync problem. Cleared by a successful sync or test.
  add column last_error text;
