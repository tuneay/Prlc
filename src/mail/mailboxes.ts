import { sql } from "@/lib/db";
import { decryptSecret, encryptSecret } from "./crypto";
import { isEmail } from "./render";
import { testConnection, type Connection } from "./transport";

/** A mailbox as the panel sees it. Never includes the secret. */
export type Mailbox = {
  id: number;
  label: string;
  from_name: string;
  from_email: string;
  username: string;
  auth_type: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  daily_limit: number;
  paused: boolean;
  last_synced_at: Date | null;
  last_error: string | null;
  created_at: Date;
  /** Copy what PrLc sends into the Sent folder over IMAP (hosts other than Gmail and Microsoft 365 don't). */
  append_sent: boolean;
  /** Outreach emails sent in the last 24 hours; the daily limit is a rolling window, like the providers' own. */
  sent_24h: number;
  scheduled: number;
  /** When the oldest send in the window drops out, if the limit is reached. */
  frees_at: Date | null;
  /** Not read for half an hour: the worker's mail loop probably isn't running. */
  sync_stale: boolean;
};

export async function listMailboxes(): Promise<Mailbox[]> {
  return sql<Mailbox[]>`
    select mb.id::int as id, mb.label, mb.from_name, mb.from_email, mb.username, mb.auth_type,
      mb.smtp_host, mb.smtp_port, mb.smtp_secure, mb.imap_host, mb.imap_port, mb.imap_secure,
      mb.daily_limit, mb.paused, mb.append_sent, mb.last_synced_at, mb.last_error, mb.created_at,
      coalesce(w.sent, 0)::int as sent_24h,
      (select count(*)::int from messages m where m.mailbox_id = mb.id and m.status = 'scheduled') as scheduled,
      case when coalesce(w.sent, 0) >= mb.daily_limit then w.oldest + interval '24 hours' end as frees_at,
      coalesce(mb.last_synced_at < now() - interval '30 minutes', true) as sync_stale
    from mailboxes mb
    left join lateral (
      select count(*) as sent, min(m.sent_at) as oldest from messages m
      where m.mailbox_id = mb.id and m.direction = 'out' and m.step is not null and m.sent_at > now() - interval '24 hours'
    ) w on true
    order by mb.id
  `;
}

export type Sender = Connection & { id: number; from_email: string; from_name: string; append_sent: boolean };

/** Login details for one mailbox, with the password decrypted. Server-side only. */
export async function loadConnection(id: number): Promise<Sender> {
  const [row] = await sql<(Omit<Sender, "secret"> & { secret_enc: string })[]>`
    select id::int as id, from_email, from_name, username, secret_enc, smtp_host, smtp_port, smtp_secure,
      imap_host, imap_port, imap_secure, append_sent
    from mailboxes where id = ${id}
  `;
  if (!row) throw new Error(`Mailbox ${id} not found`);
  const { secret_enc, ...rest } = row;
  return { ...rest, secret: decryptSecret(secret_enc) };
}

export type MailboxInput = {
  label: string;
  from_name: string;
  from_email: string;
  username: string;
  /** Empty when re-saving a mailbox whose password stays the same. */
  password: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  daily_limit: number;
  append_sent: boolean;
};

function validate(input: MailboxInput): string | null {
  if (!isEmail(input.from_email)) return "Gönderen adresi geçerli bir e-posta değil.";
  if (!input.from_name) return "Gönderen adı gerekli; alıcı bunu görür.";
  if (!input.username) return "Kullanıcı adı gerekli (çoğu sağlayıcıda e-posta adresin).";
  if (!input.smtp_host || !input.imap_host) return "SMTP ve IMAP sunucusu gerekli.";
  for (const port of [input.smtp_port, input.imap_port]) {
    if (!Number.isInteger(port) || port < 1 || port > 65535) return "Port 1–65535 arasında olmalı.";
  }
  if (!Number.isInteger(input.daily_limit) || input.daily_limit < 1 || input.daily_limit > 500) {
    return "Günlük limit 1–500 arasında olmalı.";
  }
  return null;
}

export type SaveMailboxResult = { ok: true; id: number } | { ok: false; error: string; smtp?: string | null; imap?: string | null };

/**
 * Tests the login on both servers and saves the mailbox only if both work. Saving an address that's already
 * connected updates it (new password, servers or limit).
 */
export async function saveMailbox(input: MailboxInput): Promise<SaveMailboxResult> {
  input = { ...input, from_email: input.from_email.trim().toLowerCase() };
  const problem = validate(input);
  if (problem) return { ok: false, error: problem };

  const [existing] = await sql<{ id: number }[]>`select id::int as id from mailboxes where from_email = ${input.from_email}`;
  let secret = input.password;
  if (!secret) {
    if (!existing) return { ok: false, error: "Uygulama şifresi gerekli." };
    secret = (await loadConnection(existing.id)).secret;
  }

  const { smtp, imap } = await testConnection({ ...input, secret });
  if (smtp || imap) return { ok: false, error: "Bağlantı testi geçmedi; kaydedilmedi.", smtp, imap };

  const [row] = await sql<{ id: number }[]>`
    insert into mailboxes (label, from_name, from_email, auth_type, username, secret_enc,
      smtp_host, smtp_port, smtp_secure, imap_host, imap_port, imap_secure, daily_limit, append_sent)
    values (${input.label || input.from_email}, ${input.from_name}, ${input.from_email}, 'password', ${input.username},
      ${encryptSecret(secret)}, ${input.smtp_host}, ${input.smtp_port}, ${input.smtp_secure},
      ${input.imap_host}, ${input.imap_port}, ${input.imap_secure}, ${input.daily_limit}, ${input.append_sent})
    on conflict (from_email) do update set
      label = excluded.label, from_name = excluded.from_name, auth_type = 'password', username = excluded.username,
      secret_enc = excluded.secret_enc, smtp_host = excluded.smtp_host, smtp_port = excluded.smtp_port,
      smtp_secure = excluded.smtp_secure, imap_host = excluded.imap_host, imap_port = excluded.imap_port,
      imap_secure = excluded.imap_secure, daily_limit = excluded.daily_limit, append_sent = excluded.append_sent,
      last_error = null,
      -- A different IMAP server numbers its messages differently.
      imap_uidvalidity = case when mailboxes.imap_host = excluded.imap_host then mailboxes.imap_uidvalidity end,
      imap_last_uid = case when mailboxes.imap_host = excluded.imap_host then mailboxes.imap_last_uid end
    returning id::int as id
  `;
  return { ok: true, id: row.id };
}

/** Logs in again with the stored password and records the outcome. */
export async function testMailbox(id: number) {
  let result: { smtp: string | null; imap: string | null };
  try {
    result = await testConnection(await loadConnection(id));
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    result = { smtp: message, imap: message };
  }
  const error = [result.smtp && `SMTP: ${result.smtp}`, result.imap && `IMAP: ${result.imap}`].filter(Boolean).join(" ");
  await sql`update mailboxes set last_error = ${error || null} where id = ${id}`;
  return result;
}

export async function setMailboxPaused(id: number, paused: boolean) {
  await sql`update mailboxes set paused = ${paused} where id = ${id}`;
}

export async function setMailboxLimit(id: number, dailyLimit: number) {
  if (!Number.isInteger(dailyLimit) || dailyLimit < 1 || dailyLimit > 500) throw new Error("Daily limit must be 1–500");
  await sql`update mailboxes set daily_limit = ${dailyLimit} where id = ${id}`;
}

/** Removes a mailbox. Its approved emails go back to drafts; sent and received ones stay, without a mailbox. */
export async function deleteMailbox(id: number) {
  await sql.begin(async (tx) => {
    await tx`update messages set status = 'draft', scheduled_at = null where mailbox_id = ${id} and status = 'scheduled'`;
    await tx`delete from mailboxes where id = ${id}`;
  });
}
