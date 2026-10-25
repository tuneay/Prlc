import type postgres from "postgres";
import { OUTREACH_STATUSES, type OutreachStatus } from "@/lib/campaigns";
import { sql } from "@/lib/db";
import { decryptSecret } from "./crypto";
import { deliver, fileSent, newMessageId } from "./outbox";
import { contentProblems, isEmail } from "./render";
import { describeError, isAuthError, isPermanentSmtpError } from "./transport";

/** Follow-ups go out at least this long after the previous email in the thread. */
export const FOLLOW_UP_DAYS = 3;
/** Steps per outreach: the first email and at most two follow-ups. Also the most any one address gets. */
export const MAX_STEPS = 3;
/** Approved emails from one mailbox leave this many minutes apart (random in the range). */
const GAP_MINUTES = [4, 9] as const;
/** A temporary SMTP failure is retried this much later. */
const RETRY_MINUTES = 15;

const DAY_MS = 86_400_000;

type Db = postgres.Sql | postgres.TransactionSql;

/** Everything the checks before a send look at, for one outgoing message. */
export type OutgoingFacts = {
  id: number;
  outreach_id: number;
  mailbox_id: number | null;
  status: "draft" | "scheduled" | "sent" | "failed" | "bounced";
  step: number;
  to_email: string;
  subject: string;
  body_text: string;
  template_id: number | null;
  /** The template's subject and body, to tell its [fill-in] markers from brackets the user typed. */
  template_text: string | null;
  outreach_status: OutreachStatus;
  suppressed: string | null;
  prev_status: string | null;
  prev_sent_at: Date | null;
  /** Emails already sent to this address, in any campaign. */
  sent_to_address: number;
  has_reply: boolean;
};

export function outgoingFacts(db: Db, where: postgres.PendingQuery<postgres.Row[]>) {
  return db<OutgoingFacts[]>`
    select m.id::int as id, m.outreach_id::int as outreach_id, m.mailbox_id::int as mailbox_id, m.status, m.step,
      m.to_email, m.subject, m.body_text, m.template_id::int as template_id,
      case when t.id is not null then t.subject || E'\n' || t.body end as template_text,
      o.status as outreach_status,
      (select s.reason from suppressions s where s.email = lower(m.to_email)) as suppressed,
      prev.status as prev_status, prev.sent_at as prev_sent_at,
      (select count(*)::int from messages x
       where x.direction = 'out' and x.step is not null and x.sent_at is not null and lower(x.to_email) = lower(m.to_email)
         and x.id <> m.id) as sent_to_address,
      exists (select 1 from messages r
              where r.outreach_id = m.outreach_id and r.direction = 'in' and r.classification in ('reply', 'opt_out')) as has_reply
    from messages m
    join outreach o on o.id = m.outreach_id
    left join templates t on t.id = m.template_id
    left join messages prev on prev.outreach_id = m.outreach_id and prev.direction = 'out' and prev.step = m.step - 1
    ${where}
  `;
}

export const SUPPRESSION_LABELS: Record<string, string> = {
  unsubscribed: "listeden çıkmak istedi",
  replied_no: "istemediğini yazdı",
  bounced: "adres geri döndü",
  manual: "elle eklendi",
};

/**
 * Why this email can't go out, or an empty list. Mailbox state (paused, daily limit) isn't checked here:
 * an approved email simply waits for its mailbox.
 */
export function sendProblems(f: OutgoingFacts, now = new Date()): string[] {
  if (f.status === "sent" || f.status === "bounced") return ["Bu e-posta zaten gönderildi."];
  const problems = recipientProblems(f, now);
  if (!f.mailbox_id) problems.unshift("Posta kutusu seçilmedi.");
  if (!isEmail(f.to_email)) problems.unshift("Alıcı adresi geçersiz.");
  problems.push(...contentProblems(f.subject, f.body_text, f.template_text));
  return problems;
}

/** The checks that don't depend on what the email says: who it goes to and where the thread stands. */
export function recipientProblems(
  f: Pick<OutgoingFacts, "step" | "suppressed" | "has_reply" | "outreach_status" | "prev_status" | "prev_sent_at" | "sent_to_address">,
  now = new Date(),
): string[] {
  const problems: string[] = [];
  if (f.suppressed) problems.push(`Bu adres engelli: ${SUPPRESSION_LABELS[f.suppressed] ?? f.suppressed}.`);
  if (f.has_reply) problems.push("Bu kişiden yanıt geldi; otomatik akış durdu.");
  const status = OUTREACH_STATUSES[f.outreach_status];
  if (f.step === 1 && !["new", "queued"].includes(f.outreach_status)) {
    problems.push(`Durum "${status}": ilk e-posta yalnızca Yeni ya da Sırada olanlara gider.`);
  }
  if (f.step > 1) {
    if (f.outreach_status !== "contacted") problems.push(`Durum "${status}": takip gönderilmez.`);
    if (f.prev_status !== "sent" || !f.prev_sent_at) {
      problems.push("Önceki adım gönderilmeden takip gönderilmez.");
    } else if (now.getTime() - f.prev_sent_at.getTime() < FOLLOW_UP_DAYS * DAY_MS) {
      const due = new Date(f.prev_sent_at.getTime() + FOLLOW_UP_DAYS * DAY_MS);
      problems.push(`Takip için önceki e-postadan en az ${FOLLOW_UP_DAYS} gün geçmeli (${due.toLocaleString("tr-TR")}).`);
    }
  }
  if (f.sent_to_address >= MAX_STEPS) problems.push(`Bu adrese zaten ${MAX_STEPS} e-posta gönderildi.`);
  return problems;
}

/** Message-IDs of the emails already sent in this outreach, oldest first, for In-Reply-To and References. */
export async function threadOf(db: Db, outreachId: number, beforeStep: number) {
  const rows = await db<{ message_id: string; subject: string; sent_at: Date }[]>`
    select message_id, subject, sent_at from messages
    where outreach_id = ${outreachId} and direction = 'out' and sent_at is not null and message_id is not null
      and step < ${beforeStep}
    order by step
  `;
  return {
    references: rows.map((r) => r.message_id),
    inReplyTo: rows.at(-1)?.message_id ?? null,
    firstSubject: rows[0]?.subject ?? null,
  };
}

export type SendResult = { ok: true } | { ok: false; error: string; problems?: string[] };

type MailboxRow = {
  id: number;
  from_name: string;
  from_email: string;
  username: string;
  secret_enc: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  daily_limit: number;
  paused: boolean;
  append_sent: boolean;
  sent_24h: number;
};

/**
 * Sends one outgoing message after checking everything again: suppression, outreach status, the step not
 * sent yet, the follow-up spacing, the content, and the mailbox's pause flag and daily limit.
 *
 * `scheduled` is the worker sending an approved email: a temporary failure keeps it approved and retries
 * later, and an email that stopped passing the checks goes back to drafts with the reason. From the panel
 * (`scheduled: false`) every failure is final and shown right away.
 *
 * The mailbox row stays locked for the whole send, so two sends from one mailbox never race the limit.
 */
export async function sendMessage(id: number, { scheduled = false } = {}): Promise<SendResult> {
  const [head] = await sql<{ mailbox_id: number | null }[]>`
    select mailbox_id::int as mailbox_id from messages where id = ${id} and direction = 'out'
  `;
  if (!head) return { ok: false, error: "E-posta bulunamadı." };
  if (!head.mailbox_id) return { ok: false, error: "Posta kutusu seçilmedi." };

  const filed: { mailbox?: MailboxRow; raw?: Buffer } = {};
  const result = await sql.begin(async (tx): Promise<SendResult> => {
    const [mailbox] = await tx<MailboxRow[]>`
      select id::int as id, from_name, from_email, username, secret_enc, smtp_host, smtp_port, smtp_secure,
        imap_host, imap_port, imap_secure, daily_limit, paused, append_sent,
        (select count(*)::int from messages m
         where m.mailbox_id = mailboxes.id and m.direction = 'out' and m.step is not null
           and m.sent_at > now() - interval '24 hours') as sent_24h
      from mailboxes where id = ${head.mailbox_id} for update
    `;
    const [facts] = await outgoingFacts(tx, tx`where m.id = ${id} and m.mailbox_id = ${head.mailbox_id} for update of m`);
    if (!mailbox || !facts) return { ok: false, error: "E-posta ya da posta kutusu değişti; tekrar dene." };
    if (scheduled && facts.status !== "scheduled") return { ok: false, error: "Artık onaylı değil." };

    const problems = sendProblems(facts);
    if (problems.length) {
      if (scheduled) {
        await tx`update messages set status = 'draft', scheduled_at = null, error = ${problems.join(" ")} where id = ${id}`;
      }
      return { ok: false, error: problems[0], problems };
    }
    if (mailbox.paused) return { ok: false, error: "Posta kutusu duraklatıldı." };
    if (mailbox.sent_24h >= mailbox.daily_limit) {
      return { ok: false, error: `Günlük limit doldu (${mailbox.sent_24h}/${mailbox.daily_limit}, son 24 saat).` };
    }

    const thread = await threadOf(tx, facts.outreach_id, facts.step);
    const messageId = newMessageId(mailbox.from_email);
    try {
      const { raw } = await deliver(
        { ...mailbox, secret: decryptSecret(mailbox.secret_enc) },
        {
          to: [{ name: "", address: facts.to_email.trim() }],
          subject: facts.subject,
          text: facts.body_text,
          messageId,
          inReplyTo: thread.inReplyTo,
          references: thread.references,
          listUnsubscribe: true,
        },
      );
      Object.assign(filed, { mailbox, raw });
    } catch (err) {
      const error = describeError(err);
      if (isAuthError(err)) {
        // A revoked app password fails every send: stop the mailbox instead of failing a whole batch.
        await tx`update mailboxes set paused = true, last_error = ${`Gönderim durduruldu. ${error}`} where id = ${mailbox.id}`;
        if (scheduled) return { ok: false, error };
      } else if (scheduled && !isPermanentSmtpError(err)) {
        await tx`
          update messages set error = ${error}, scheduled_at = now() + make_interval(mins => ${RETRY_MINUTES}) where id = ${id}
        `;
        return { ok: false, error };
      }
      await tx`update messages set status = 'failed', scheduled_at = null, error = ${error} where id = ${id}`;
      return { ok: false, error };
    }

    await tx`
      update messages set status = 'sent', sent_at = now(), message_id = ${messageId}, in_reply_to = ${thread.inReplyTo},
        from_email = ${mailbox.from_email}, error = null
      where id = ${id}
    `;
    await tx`
      update outreach set
        status = case when status in ('new', 'queued') then 'contacted' else status end,
        last_contacted_at = now(),
        next_step_at = case when ${facts.step} < ${MAX_STEPS} then now() + make_interval(days => ${FOLLOW_UP_DAYS}) end,
        contact_email = coalesce(contact_email, ${facts.to_email})
      where id = ${facts.outreach_id}
    `;
    return { ok: true };
  });
  // After the commit, so the mailbox isn't held locked while IMAP works. A failed copy doesn't undo the send.
  if (result.ok && filed.mailbox && filed.raw) {
    const problem = await fileSent(filed.mailbox, filed.raw);
    if (problem) await sql`update mailboxes set last_error = ${problem} where id = ${filed.mailbox.id}`;
  }
  return result;
}

export type DraftInput = {
  outreachId: number;
  step: number;
  mailboxId: number;
  templateId: number | null;
  to: string;
  subject: string;
  body: string;
};

/**
 * Saves the email for an outreach step as a draft. Editing an approved or failed email makes it a draft again,
 * so what goes out is always what was approved last.
 */
export async function saveDraft(input: DraftInput): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const [mailbox] = await sql<{ from_email: string }[]>`select from_email from mailboxes where id = ${input.mailboxId}`;
  if (!mailbox) return { ok: false, error: "Posta kutusu bulunamadı." };
  if (!Number.isInteger(input.step) || input.step < 1 || input.step > MAX_STEPS) return { ok: false, error: "Geçersiz adım." };
  const [{ sent_step }] = await sql<{ sent_step: number }[]>`
    select coalesce(max(step), 0)::int as sent_step from messages
    where outreach_id = ${input.outreachId} and direction = 'out' and sent_at is not null
  `;
  if (input.step !== sent_step + 1) return { ok: false, error: `Sıradaki adım ${sent_step + 1}. adım.` };

  const [row] = await sql<{ id: number }[]>`
    insert into messages (outreach_id, mailbox_id, direction, status, step, from_email, to_email, subject, body_text, template_id)
    values (${input.outreachId}, ${input.mailboxId}, 'out', 'draft', ${input.step}, ${mailbox.from_email},
      ${input.to.trim()}, ${input.subject.trim()}, ${input.body.replace(/\r\n?/g, "\n").trim()}, ${input.templateId})
    on conflict (outreach_id, step) where direction = 'out' do update set
      mailbox_id = excluded.mailbox_id, status = 'draft', from_email = excluded.from_email, to_email = excluded.to_email,
      subject = excluded.subject, body_text = excluded.body_text, template_id = excluded.template_id,
      scheduled_at = null, error = null
    where messages.status in ('draft', 'scheduled', 'failed')
    returning id::int as id
  `;
  if (!row) return { ok: false, error: "Bu adım zaten gönderildi." };
  return { ok: true, id: row.id };
}

/** Shows why a send from the panel didn't happen (limit, pause…) on the email itself. */
export async function noteError(id: number, error: string) {
  await sql`update messages set error = ${error} where id = ${id} and status in ('draft', 'scheduled', 'failed')`;
}

export async function deleteDraft(id: number) {
  await sql`delete from messages where id = ${id} and direction = 'out' and status in ('draft', 'scheduled', 'failed')`;
}

/** Takes an approved email back to drafts. */
export async function unschedule(id: number) {
  await sql`update messages set status = 'draft', scheduled_at = null where id = ${id} and status = 'scheduled'`;
}

/**
 * Approves drafts the user has read. Each mailbox sends them a few minutes apart, after anything it already
 * has waiting; the daily limit is applied at send time, so a big batch spills into the next day by itself.
 */
export async function approveDrafts(ids: number[]) {
  if (ids.length === 0) return { approved: 0, skipped: [] as { id: number; problems: string[] }[] };
  return sql.begin(async (tx) => {
    const facts = await outgoingFacts(
      tx,
      tx`where m.id in ${tx(ids)} and m.direction = 'out' and m.status in ('draft', 'failed') order by m.id for update of m`,
    );
    const skipped: { id: number; problems: string[] }[] = [];
    const byMailbox = new Map<number, OutgoingFacts[]>();
    for (const f of facts) {
      const problems = sendProblems(f);
      if (problems.length) {
        skipped.push({ id: f.id, problems });
        await tx`update messages set error = ${problems.join(" ")} where id = ${f.id}`;
        continue;
      }
      byMailbox.set(f.mailbox_id!, [...(byMailbox.get(f.mailbox_id!) ?? []), f]);
    }

    let approved = 0;
    for (const [mailboxId, rows] of byMailbox) {
      const [{ last }] = await tx<{ last: Date | null }[]>`
        select greatest(
          (select max(scheduled_at) from messages where mailbox_id = ${mailboxId} and status = 'scheduled'),
          (select max(sent_at) from messages where mailbox_id = ${mailboxId} and direction = 'out')
        ) as last
      `;
      let at = Math.max(Date.now(), last ? last.getTime() + gap() : 0);
      for (const f of rows) {
        await tx`update messages set status = 'scheduled', scheduled_at = ${new Date(at)}, error = null where id = ${f.id}`;
        approved++;
        at += gap();
      }
    }
    return { approved, skipped };
  });
}

const gap = () => (GAP_MINUTES[0] + Math.random() * (GAP_MINUTES[1] - GAP_MINUTES[0])) * 60_000;

/**
 * Sends approved emails that are due, at most one per mailbox per call; the worker calls this every minute.
 * Paused mailboxes and ones at their daily limit are left alone until they're free again.
 */
export async function sendDue() {
  const due = await sql<{ id: number }[]>`
    select distinct on (m.mailbox_id) m.id::int as id
    from messages m join mailboxes mb on mb.id = m.mailbox_id
    where m.status = 'scheduled' and m.scheduled_at <= now() and not mb.paused
      and (select count(*) from messages s
           where s.mailbox_id = mb.id and s.direction = 'out' and s.step is not null
             and s.sent_at > now() - interval '24 hours') < mb.daily_limit
    order by m.mailbox_id, m.scheduled_at, m.id
  `;
  const stats = { due: due.length, sent: 0, failed: 0, errors: [] as string[] };
  for (const { id } of due) {
    const result = await sendMessage(id, { scheduled: true });
    if (result.ok) stats.sent++;
    else {
      stats.failed++;
      stats.errors.push(`message ${id}: ${result.error}`);
    }
  }
  return stats;
}
