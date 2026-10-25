import { randomUUID } from "node:crypto";
import { simpleParser } from "mailparser";
import addressparser from "nodemailer/lib/addressparser";
import MailComposer from "nodemailer/lib/mail-composer";
import { sql } from "@/lib/db";
import { outreachOfMessageIds } from "./links";
import { loadConnection, type Sender } from "./mailboxes";
import { appendToSent, getMessage, getSource, setFlag, type Address } from "./reader";
import { isEmail } from "./render";
import { describeError, smtpTransport } from "./transport";

// Building and sending one email, for outreach and for everything written in the mail client. Always plain
// text: no HTML part, no tracking pixel, links exactly as written.

export type OutgoingEmail = {
  to: Address[];
  cc?: Address[];
  bcc?: Address[];
  subject: string;
  text: string;
  messageId: string;
  inReplyTo?: string | null;
  references?: string[];
  attachments?: { filename: string; content: Buffer; contentType?: string }[];
  /** Outreach adds a List-Unsubscribe (mailto) header; personal mail doesn't. */
  listUnsubscribe?: boolean;
};

export const newMessageId = (fromEmail: string) => `<${randomUUID()}@${fromEmail.split("@")[1]}>`;

const plainText = (text: string) => text.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim() + "\n";

function compose(sender: Sender, mail: OutgoingEmail, date: Date, keepBcc: boolean) {
  const node = new MailComposer({
    from: { name: sender.from_name, address: sender.from_email },
    to: mail.to,
    cc: mail.cc?.length ? mail.cc : undefined,
    bcc: mail.bcc?.length ? mail.bcc : undefined,
    subject: mail.subject.trim(),
    text: plainText(mail.text),
    textEncoding: "quoted-printable",
    messageId: mail.messageId,
    inReplyTo: mail.inReplyTo ?? undefined,
    references: mail.references?.length ? mail.references : undefined,
    date,
    list: mail.listUnsubscribe ? { unsubscribe: `mailto:${sender.from_email}?subject=unsubscribe` } : undefined,
    attachments: mail.attachments?.map((a) => ({ filename: a.filename, content: a.content, contentType: a.contentType })),
    disableFileAccess: true,
    disableUrlAccess: true,
  }).compile();
  // Bcc never goes into the copy recipients see; the copy filed in Sent keeps it, like any mail client.
  node.keepBcc = keepBcc;
  return node.build();
}

/**
 * Sends over SMTP and returns the message as it should be filed in Sent. Throws the SMTP error as is, so
 * callers can tell a refused login from a refused recipient.
 */
export async function deliver(sender: Sender, mail: OutgoingEmail): Promise<{ raw: Buffer; rejected: string[] }> {
  const date = new Date();
  const raw = await compose(sender, mail, date, false);
  const recipients = [...mail.to, ...(mail.cc ?? []), ...(mail.bcc ?? [])].map((a) => a.address);
  const transport = smtpTransport(sender);
  let rejected: string[];
  try {
    const info = await transport.sendMail({ envelope: { from: sender.from_email, to: recipients }, raw });
    rejected = info.rejected.map(String);
    if (info.accepted.length === 0) {
      throw Object.assign(new Error("Alıcı adresi sunucu tarafından reddedildi."), { code: "EENVELOPE" });
    }
  } finally {
    transport.close();
  }
  return { raw: mail.bcc?.length ? await compose(sender, mail, date, true) : raw, rejected };
}

/** Files the sent copy in the Sent folder when the host doesn't. Returns a problem, or null; never throws. */
export async function fileSent(sender: Pick<Sender, "id" | "append_sent">, raw: Buffer) {
  if (!sender.append_sent) return null;
  try {
    await appendToSent(sender.id, raw);
    return null;
  } catch (err) {
    return `Gönderildi, ama Gönderilenler klasörüne kopyalanamadı: ${describeError(err)}`;
  }
}

/** "Ada <ada@x.com>, bob@y.com" → addresses. Invalid ones are returned separately. */
export function parseAddresses(value: string) {
  const valid: Address[] = [];
  const invalid: string[] = [];
  for (const a of addressparser(value, { flatten: true })) {
    const address = a.address?.trim().toLowerCase() ?? "";
    if (isEmail(address)) valid.push({ name: a.name ?? "", address });
    else if (address || a.name) invalid.push(a.address || a.name);
  }
  return { valid, invalid };
}

export type ComposeMode = "new" | "reply" | "all" | "forward";

export type ComposeInput = {
  mailboxId: number;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  text: string;
  /** The message being answered or forwarded. */
  original?: { mailboxId: number; path: string; uid: number; mode: Exclude<ComposeMode, "new">; withAttachments: boolean };
  attachments: { filename: string; content: Buffer; contentType: string }[];
  /** The user saw that some recipients are on the suppression list and sends anyway. */
  allowSuppressed: boolean;
};

export type ComposeResult = { ok: true; warning: string | null } | { ok: false; error: string; suppressed?: string[] };

const MAX_RECIPIENTS = 50;
const MAX_ATTACHMENTS = 20_000_000;

/**
 * Sends an email written in the mail client. Replies and forwards carry In-Reply-To/References so they stay in
 * the thread; a reply in an outreach thread is also recorded there. The original gets \Answered or $Forwarded.
 */
export async function sendEmail(input: ComposeInput): Promise<ComposeResult> {
  const to = parseAddresses(input.to);
  const cc = parseAddresses(input.cc);
  const bcc = parseAddresses(input.bcc);
  const invalid = [...to.invalid, ...cc.invalid, ...bcc.invalid];
  if (invalid.length) return { ok: false, error: `Geçersiz adres: ${invalid.join(", ")}` };
  if (to.valid.length === 0) return { ok: false, error: "En az bir alıcı gerekli." };
  const everyone = [...to.valid, ...cc.valid, ...bcc.valid];
  if (everyone.length > MAX_RECIPIENTS) return { ok: false, error: `Bir e-postada en fazla ${MAX_RECIPIENTS} alıcı olabilir.` };
  if (!input.subject.trim() && !input.text.trim()) return { ok: false, error: "Konu ve metin boş." };

  const suppressed = await sql<{ email: string }[]>`
    select email from suppressions where email in ${sql(everyone.map((a) => a.address))}
  `;
  if (suppressed.length && !input.allowSuppressed) {
    return {
      ok: false,
      error: "Bazı alıcılar engelli listesinde (daha önce istemediğini söyledi ya da adres geri döndü).",
      suppressed: suppressed.map((s) => s.email),
    };
  }

  let inReplyTo: string | null = null;
  let references: string[] = [];
  const attachments = [...input.attachments];
  const original = input.original;
  if (original) {
    const message = await getMessage(original.mailboxId, original.path, original.uid);
    if (!message) return { ok: false, error: "Yanıtlanan e-posta artık bulunamıyor." };
    inReplyTo = message.messageId;
    references = [...new Set([...message.references, ...(message.messageId ? [message.messageId] : [])])].slice(-20);
    if (original.mode === "forward" && original.withAttachments && message.attachments.length) {
      const source = await getSource(original.mailboxId, original.path, original.uid);
      const parsed = source ? await simpleParser(source) : null;
      for (const a of parsed?.attachments ?? []) {
        if (a.related) continue;
        attachments.push({ filename: a.filename ?? "ek", content: a.content, contentType: a.contentType });
      }
    }
  }
  if (attachments.reduce((n, a) => n + a.content.length, 0) > MAX_ATTACHMENTS) {
    return { ok: false, error: "Ekler toplamda 20 MB'ı geçiyor." };
  }

  const sender = await loadConnection(input.mailboxId);
  const messageId = newMessageId(sender.from_email);
  let sent: { raw: Buffer; rejected: string[] };
  try {
    sent = await deliver(sender, {
      to: to.valid,
      cc: cc.valid,
      bcc: bcc.valid,
      subject: input.subject,
      text: input.text,
      messageId,
      inReplyTo,
      references,
      attachments,
    });
  } catch (err) {
    return { ok: false, error: describeError(err) };
  }

  const warnings = [
    sent.rejected.length ? `Şu alıcılar reddedildi: ${sent.rejected.join(", ")}.` : null,
    await fileSent(sender, sent.raw),
  ];
  if (original) {
    await setFlag(original.mailboxId, original.path, original.uid, original.mode === "forward" ? "$Forwarded" : "\\Answered", true).catch(
      () => {},
    );
  }
  await recordInOutreach(sender, { to: to.valid[0].address, subject: input.subject, text: input.text, messageId, inReplyTo, references });
  return { ok: true, warning: warnings.filter(Boolean).join(" ") || null };
}

/** A reply written to someone in an outreach thread goes into that thread too (without a step: it isn't a cold email). */
async function recordInOutreach(
  sender: Sender,
  m: { to: string; subject: string; text: string; messageId: string; inReplyTo: string | null; references: string[] },
) {
  const thread = await outreachOfMessageIds([...(m.inReplyTo ? [m.inReplyTo] : []), ...m.references]);
  if (!thread) return;
  await sql`
    insert into messages (outreach_id, mailbox_id, direction, status, from_email, to_email, subject, body_text,
      message_id, in_reply_to, sent_at)
    values (${thread.outreach_id}, ${sender.id}, 'out', 'sent', ${sender.from_email}, ${m.to}, ${m.subject.trim() || "(konu yok)"},
      ${plainText(m.text).trim()}, ${m.messageId}, ${m.inReplyTo}, now())
    on conflict (message_id) do nothing
  `;
  if (thread.incoming_id) await sql`update messages set handled_at = coalesce(handled_at, now()) where id = ${thread.incoming_id}`;
  await sql`update outreach set last_contacted_at = now() where id = ${thread.outreach_id}`;
}
