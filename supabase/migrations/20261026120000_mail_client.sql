-- The panel as a mail client: reading folders live over IMAP, writing any email.

-- Whether PrLc copies what it sends into the mailbox's Sent folder (IMAP APPEND). Gmail and Microsoft 365 file
-- SMTP sends there themselves; most other hosts (Hostinger, cPanel, Zoho, Fastmail) don't.
alter table public.mailboxes add column append_sent boolean not null default true;

update public.mailboxes set append_sent = false where smtp_host in ('smtp.gmail.com', 'smtp.office365.com');
