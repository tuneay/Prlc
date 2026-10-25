import type { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { sql } from "@/lib/db";
import {
  isAutoReply,
  isPermanentBounce,
  looksLikeBounce,
  looksLikeOptOut,
  messageIdsIn,
  parseHeaderBlock,
  splitQuoted,
} from "./classify";
import { loadConnection } from "./mailboxes";
import { describeError, imapClient } from "./transport";

// Reads INBOX of each connected mailbox, read-only (nothing is marked as seen or moved), and keeps what belongs
// to an outreach thread: replies, out-of-office answers, "no thanks" and bounce reports. Everything else in the
// inbox is never downloaded beyond its headers.

const HEADERS = ["in-reply-to", "references", "content-type", "auto-submitted", "x-autoreply", "x-autorespond", "precedence"];
const MAX_SOURCE = 3_000_000;
const MAX_BODY = 100_000;
const CLOCK_SKEW_MS = 5 * 60_000;

type Sent = { id: number; outreach_id: number; mailbox_id: number | null; message_id: string; to_email: string; sent_at: Date };

export type SyncStats = { scanned: number; replies: number; autoReplies: number; optOuts: number; bounces: number };

const emptyStats = (): SyncStats => ({ scanned: 0, replies: 0, autoReplies: 0, optOuts: 0, bounces: 0 });

/** Syncs every mailbox. One mailbox failing (wrong password, server down) doesn't stop the others. */
export async function syncAll() {
  const mailboxes = await sql<{ id: number; from_email: string }[]>`
    select id::int as id, from_email from mailboxes where imap_host is not null order by id
  `;
  const total = { mailboxes: mailboxes.length, ...emptyStats(), errors: [] as string[] };
  for (const mb of mailboxes) {
    try {
      const stats = await syncMailbox(mb.id);
      for (const key of Object.keys(stats) as (keyof SyncStats)[]) total[key] += stats[key];
    } catch (err) {
      total.errors.push(`${mb.from_email}: ${describeError(err)}`);
    }
  }
  return total;
}

export async function syncMailbox(mailboxId: number): Promise<SyncStats> {
  const conn = await loadConnection(mailboxId);
  const [state] = await sql<{ imap_uidvalidity: string | null; imap_last_uid: string | null }[]>`
    select imap_uidvalidity, imap_last_uid from mailboxes where id = ${mailboxId}
  `;
  const sent = await sql<Sent[]>`
    select id::int as id, outreach_id::int as outreach_id, mailbox_id::int as mailbox_id, message_id,
      lower(to_email) as to_email, sent_at
    from messages where direction = 'out' and sent_at is not null and message_id is not null
  `;
  const byMessageId = new Map(sent.map((s) => [s.message_id, s]));
  // Fallback for replies that lost their headers: the address this mailbox wrote to, after the first email.
  const byRecipient = new Map<string, Sent>();
  for (const s of sent) {
    const known = byRecipient.get(s.to_email);
    if (s.mailbox_id === mailboxId && (!known || s.sent_at < known.sent_at)) byRecipient.set(s.to_email, s);
  }
  const ownSends = sent.filter((s) => s.mailbox_id === mailboxId);

  const client = imapClient(conn);
  const stats = emptyStats();
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      const box = client.mailbox;
      if (!box) throw new Error("INBOX could not be opened");
      const validity = String(box.uidValidity);
      const lastUid = state?.imap_uidvalidity === validity && state.imap_last_uid ? Number(state.imap_last_uid) : null;

      let uids: number[] = [];
      if (lastUid !== null) {
        if (box.uidNext - 1 > lastUid) uids = (await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })) || [];
      } else if (ownSends.length > 0) {
        // First sync (or the server renumbered): only mail since this mailbox's first send can be a reply.
        const first = ownSends.reduce((a, b) => (a.sent_at < b.sent_at ? a : b)).sent_at;
        uids = (await client.search({ since: new Date(first.getTime() - 86_400_000) }, { uid: true })) || [];
      }
      uids = uids.filter((uid) => lastUid === null || uid > lastUid);

      const candidates: { uid: number; kind: "thread" | "bounce" | "recipient"; match: Sent | null }[] = [];
      if (uids.length > 0) {
        for await (const msg of client.fetch(uids, { uid: true, envelope: true, internalDate: true, headers: HEADERS }, { uid: true })) {
          stats.scanned++;
          const headers = parseHeaderBlock(msg.headers);
          const from = msg.envelope?.from?.[0]?.address?.toLowerCase() ?? "";
          const subject = msg.envelope?.subject ?? "";
          if (from === conn.from_email.toLowerCase()) continue;
          const refs = [...messageIdsIn(headers.get("in-reply-to")), ...messageIdsIn(headers.get("references"))];
          const match = refs.map((id) => byMessageId.get(id)).find(Boolean) ?? null;
          if (looksLikeBounce(from, subject, headers.get("content-type") ?? "")) {
            candidates.push({ uid: msg.uid, kind: "bounce", match });
          } else if (match) {
            candidates.push({ uid: msg.uid, kind: "thread", match });
          } else if (byRecipient.has(from)) {
            const first = byRecipient.get(from)!;
            const at = msg.internalDate ? new Date(msg.internalDate) : new Date();
            // Servers keep whole seconds and their clocks drift; allow a few minutes.
            if (at.getTime() >= first.sent_at.getTime() - CLOCK_SKEW_MS) {
              candidates.push({ uid: msg.uid, kind: "recipient", match: first });
            }
          }
        }
      }

      for (const c of candidates) {
        const kind = await handleCandidate(client, mailboxId, validity, c, byMessageId, conn.from_email);
        if (kind) stats[kind]++;
      }

      await sql`
        update mailboxes set imap_uidvalidity = ${validity}, imap_last_uid = ${Math.max(lastUid ?? 0, box.uidNext - 1)},
          last_synced_at = now(), last_error = null
        where id = ${mailboxId}
      `;
    } finally {
      lock.release();
    }
    await client.logout();
  } catch (err) {
    client.close();
    await sql`update mailboxes set last_error = ${`Gelen kutusu okunamadı: ${describeError(err)}`} where id = ${mailboxId}`;
    throw err;
  }
  return stats;
}

async function handleCandidate(
  client: ImapFlow,
  mailboxId: number,
  validity: string,
  c: { uid: number; kind: "thread" | "bounce" | "recipient"; match: Sent | null },
  byMessageId: Map<string, Sent>,
  mailboxEmail: string,
): Promise<keyof SyncStats | null> {
  const fetched = await client.fetchOne(String(c.uid), { uid: true, source: { maxLength: MAX_SOURCE }, internalDate: true }, { uid: true });
  if (!fetched || !fetched.source) return null;
  const source = fetched.source.toString("utf8");
  const parsed = await simpleParser(fetched.source, { skipImageLinks: true, skipTextToHtml: true, skipTextLinks: true });
  const subject = parsed.subject ?? "";
  const from = parsed.from?.value[0]?.address?.toLowerCase() ?? "";
  const receivedAt = parsed.date ?? (fetched.internalDate ? new Date(fetched.internalDate) : new Date());
  const messageId = parsed.messageId ?? `<imap-${mailboxId}-${validity}-${c.uid}@prlc.local>`;
  const text = (parsed.text ?? "").slice(0, MAX_BODY);

  if (c.kind === "bounce") {
    // The report quotes the original email; find which of ours it is.
    const original = c.match ?? messageIdsIn(source).map((id) => byMessageId.get(id)).find(Boolean);
    if (!original || !isPermanentBounce(source, subject)) return null;
    const stored = await storeIncoming({
      outreachId: original.outreach_id,
      mailboxId,
      from: from || "mailer-daemon",
      to: mailboxEmail,
      subject,
      text,
      messageId,
      inReplyTo: original.message_id,
      receivedAt,
      classification: "bounce",
    });
    if (stored) await recordBounce(original);
    return stored ? "bounces" : null;
  }

  const sentTo = c.match!;
  const headers = new Map<string, string>();
  for (const [key, value] of parsed.headers) if (typeof value === "string") headers.set(key, value);
  const { fresh } = splitQuoted(text);
  const classification = isAutoReply(headers, subject) ? "auto_reply" : looksLikeOptOut(fresh, subject) ? "opt_out" : "reply";
  // The List-Unsubscribe mailto arrives as a new email with subject "unsubscribe": a request, not a reply.
  const isUnsubscribeRequest = c.kind === "recipient" && /^\s*unsubscribe\s*$/i.test(subject);
  const stored = await storeIncoming({
    outreachId: sentTo.outreach_id,
    mailboxId,
    from,
    to: parsed.to && !Array.isArray(parsed.to) ? (parsed.to.value[0]?.address ?? mailboxEmail) : mailboxEmail,
    subject,
    text,
    messageId,
    inReplyTo: messageIdsIn(parsed.inReplyTo)[0] ?? null,
    receivedAt,
    classification,
  });
  if (!stored) return null;
  if (classification !== "auto_reply") await recordReply(sentTo.outreach_id, receivedAt, { countsAsReply: !isUnsubscribeRequest });
  return classification === "auto_reply" ? "autoReplies" : classification === "opt_out" ? "optOuts" : "replies";
}

async function storeIncoming(m: {
  outreachId: number;
  mailboxId: number;
  from: string;
  to: string;
  subject: string;
  text: string;
  messageId: string;
  inReplyTo: string | null;
  receivedAt: Date;
  classification: "reply" | "auto_reply" | "opt_out" | "bounce";
}) {
  const rows = await sql`
    insert into messages (outreach_id, mailbox_id, direction, status, from_email, to_email, subject, body_text,
      message_id, in_reply_to, received_at, classification)
    values (${m.outreachId}, ${m.mailboxId}, 'in', 'received', ${m.from}, ${m.to}, ${m.subject || "(konu yok)"},
      ${m.text}, ${m.messageId}, ${m.inReplyTo}, ${m.receivedAt}, ${m.classification})
    on conflict (message_id) do nothing
    returning id
  `;
  return rows.length > 0;
}

/** The founder answered: stop the sequence and drop follow-ups waiting for approval. */
async function recordReply(outreachId: number, receivedAt: Date, { countsAsReply }: { countsAsReply: boolean }) {
  await sql.begin(async (tx) => {
    if (countsAsReply) {
      await tx`
        update outreach set
          status = case when status in ('not_interested', 'skip') then status else 'replied' end,
          replied_at = coalesce(replied_at, ${receivedAt}), next_step_at = null
        where id = ${outreachId}
      `;
    } else {
      await tx`update outreach set next_step_at = null where id = ${outreachId}`;
    }
    await tx`
      delete from messages where outreach_id = ${outreachId} and direction = 'out' and step > 1
        and status in ('draft', 'scheduled', 'failed')
    `;
  });
}

/** The address doesn't exist: mark the email and the outreach, and never write to it again. */
async function recordBounce(original: Sent) {
  await sql.begin(async (tx) => {
    await tx`update messages set status = 'bounced' where id = ${original.id}`;
    await tx`
      update outreach set status = case when status in ('contacted', 'queued', 'new') then 'bounced' else status end,
        next_step_at = null
      where id = ${original.outreach_id}
    `;
    await tx`insert into suppressions (email, reason) values (${original.to_email}, 'bounced') on conflict (email) do nothing`;
    await tx`
      delete from messages where outreach_id = ${original.outreach_id} and direction = 'out'
        and status in ('draft', 'scheduled', 'failed')
    `;
  });
}
