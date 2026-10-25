import type { ImapFlow, ListResponse, MessageAddressObject, MessageStructureObject } from "imapflow";
import { simpleParser, type AddressObject } from "mailparser";
import { sanitizeEmailHtml } from "./html";
import { cachedFolders, withImap } from "./pool";

// Reading a mailbox live over IMAP, like a mail client: folders, a page of messages, one message, its
// attachments. Nothing here is copied into Postgres.

export type Address = { name: string; address: string };

/** Special folders by their IMAP special-use flag, in the order the panel lists them. */
export const SPECIAL_FOLDERS = {
  "\\Inbox": "Gelen kutusu",
  "\\Sent": "Gönderilenler",
  "\\Drafts": "Taslaklar",
  "\\Archive": "Arşiv",
  "\\All": "Tüm postalar",
  "\\Flagged": "Yıldızlı",
  "\\Junk": "Spam",
  "\\Trash": "Çöp kutusu",
} as const;
export type SpecialFolder = keyof typeof SPECIAL_FOLDERS;
export const isSpecialFolder = (value: string): value is SpecialFolder => value in SPECIAL_FOLDERS;

// For servers that don't announce special-use flags (ImapFlow already knows the common localized names).
const FOLDER_NAMES: Partial<Record<SpecialFolder, RegExp>> = {
  "\\Sent": /^(sent|sent items|sent messages|sent mail|gönderilmiş.*|gönderilen.*)$/i,
  "\\Drafts": /^(drafts?|taslaklar)$/i,
  "\\Archive": /^(archives?|arşiv)$/i,
  "\\Junk": /^(junk|spam|junk e-?mail)$/i,
  "\\Trash": /^(trash|bin|deleted items|deleted messages|çöp.*)$/i,
};

function findSpecial(list: ListResponse[], special: SpecialFolder) {
  if (special === "\\Inbox") return list.find((f) => f.path.toUpperCase() === "INBOX") ?? null;
  return list.find((f) => f.specialUse === special) ?? list.find((f) => FOLDER_NAMES[special]?.test(f.name)) ?? null;
}

/** A folder path for a special-use name ("\Sent"), or the path itself. Null when the mailbox has no such folder. */
export async function resolveFolder(mailboxId: number, client: ImapFlow, folder: string) {
  if (!isSpecialFolder(folder)) return folder;
  return findSpecial(await cachedFolders(mailboxId, client), folder)?.path ?? null;
}

/** The special folder, created when the mailbox doesn't have one (some hosts start without Sent or Archive). */
async function ensureFolder(mailboxId: number, client: ImapFlow, special: SpecialFolder, name: string) {
  const existing = await resolveFolder(mailboxId, client, special);
  if (existing) return existing;
  const list = await cachedFolders(mailboxId, client);
  const delimiter = list[0]?.delimiter ?? "/";
  // Dovecot-style servers (Hostinger, cPanel) keep every folder under INBOX.
  const underInbox = list.length > 1 && list.every((f) => f.path.toUpperCase() === "INBOX" || f.path.toUpperCase().startsWith(`INBOX${delimiter}`));
  const candidates = underInbox ? [`INBOX${delimiter}${name}`, name] : [name, `INBOX${delimiter}${name}`];
  for (const path of candidates) {
    try {
      await client.mailboxCreate(path);
      await cachedFolders(mailboxId, client, { fresh: true });
      return path;
    } catch {
      // Try the other place.
    }
  }
  throw new Error(`"${name}" klasörü oluşturulamadı.`);
}

export type Folder = {
  path: string;
  name: string;
  label: string;
  specialUse: SpecialFolder | null;
  depth: number;
  selectable: boolean;
  unseen: number | null;
  messages: number | null;
};

/** The mailbox's folders with their unread counts: special folders first, then the rest by path. */
export async function listFolders(mailboxId: number): Promise<Folder[]> {
  return withImap(mailboxId, async (client) => {
    const list = await client.list({ statusQuery: { messages: true, unseen: true } });
    const specials = new Map<string, SpecialFolder>();
    for (const special of Object.keys(SPECIAL_FOLDERS) as SpecialFolder[]) {
      const found = findSpecial(list, special);
      if (found && !specials.has(found.path)) specials.set(found.path, special);
    }
    const order = Object.keys(SPECIAL_FOLDERS);
    return list
      .map((f): Folder => {
        const specialUse = specials.get(f.path) ?? null;
        return {
          path: f.path,
          name: f.name,
          label: specialUse ? SPECIAL_FOLDERS[specialUse] : f.name,
          specialUse,
          depth: specialUse ? 0 : f.parent.filter((p) => p.toUpperCase() !== "INBOX").length,
          selectable: !f.flags.has("\\Noselect") && !f.flags.has("\\NonExistent"),
          unseen: f.status?.unseen ?? null,
          messages: f.status?.messages ?? null,
        };
      })
      .sort((a, b) => {
        const ai = a.specialUse ? order.indexOf(a.specialUse) : order.length;
        const bi = b.specialUse ? order.indexOf(b.specialUse) : order.length;
        return ai - bi || a.path.localeCompare(b.path, "tr");
      });
  });
}

export type MessageSummary = {
  mailboxId: number;
  path: string;
  uid: number;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  from: Address | null;
  to: Address[];
  cc: Address[];
  subject: string;
  date: Date | null;
  size: number;
};

const toAddresses = (list: MessageAddressObject[] | undefined): Address[] =>
  (list ?? []).filter((a) => a.address).map((a) => ({ name: a.name ?? "", address: a.address!.toLowerCase() }));

/**
 * One page of a folder, newest first. Without a query, pages are cut by message number, so only that page is
 * fetched. With one, IMAP SEARCH finds the matches (subject, sender, recipients and text) and the page is cut
 * from them.
 */
export async function listMessages(
  mailboxId: number,
  folder: string,
  { page = 1, pageSize = 50, query = "" }: { page?: number; pageSize?: number; query?: string } = {},
): Promise<{ items: MessageSummary[]; total: number; path: string | null }> {
  return withImap(mailboxId, async (client) => {
    const path = await resolveFolder(mailboxId, client, folder);
    if (!path) return { items: [], total: 0, path: null };
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      let range: string | number[];
      let byUid = false;
      let total: number;
      const q = query.trim();
      if (q) {
        const uids =
          (await client.search({ or: [{ subject: q }, { from: q }, { to: q }, { cc: q }, { body: q }] }, { uid: true })) || [];
        uids.sort((a, b) => a - b);
        total = uids.length;
        range = uids.slice(Math.max(0, total - page * pageSize), Math.max(0, total - (page - 1) * pageSize));
        byUid = true;
        if (range.length === 0) return { items: [], total, path };
      } else {
        total = client.mailbox ? client.mailbox.exists : 0;
        const end = total - (page - 1) * pageSize;
        if (end < 1) return { items: [], total, path };
        range = `${Math.max(1, end - pageSize + 1)}:${end}`;
      }
      const items: (MessageSummary & { seq?: number })[] = [];
      for await (const msg of client.fetch(range, { uid: true, flags: true, envelope: true, internalDate: true, size: true }, { uid: byUid })) {
        const env = msg.envelope;
        const date = env?.date ?? msg.internalDate;
        items.push({
          mailboxId,
          path,
          uid: msg.uid,
          seq: msg.seq,
          seen: msg.flags?.has("\\Seen") ?? false,
          flagged: msg.flags?.has("\\Flagged") ?? false,
          answered: msg.flags?.has("\\Answered") ?? false,
          from: toAddresses(env?.from)[0] ?? null,
          to: toAddresses(env?.to),
          cc: toAddresses(env?.cc),
          subject: env?.subject ?? "",
          date: date ? new Date(date) : null,
          size: msg.size ?? 0,
        });
      }
      items.sort((a, b) => b.seq! - a.seq!);
      return { items, total, path };
    } finally {
      lock.release();
    }
  });
}

export type Attachment = { part: string; filename: string; contentType: string; size: number };

export type MessageDetail = {
  mailboxId: number;
  path: string;
  uid: number;
  seen: boolean;
  flagged: boolean;
  from: Address[];
  to: Address[];
  cc: Address[];
  replyTo: Address[];
  subject: string;
  date: Date | null;
  messageId: string | null;
  inReplyTo: string | null;
  references: string[];
  /** Plain text: the text part, or text made from the HTML. */
  text: string;
  /** Sanitized HTML with remote images held back, or null for plain-text emails. */
  html: string | null;
  remoteImages: number;
  attachments: Attachment[];
};

/** Parts a reader would call attachments: anything with a file name that isn't an image inside the HTML. */
function attachmentsOf(node: MessageStructureObject | undefined, inlineIds: Set<string>, out: Attachment[] = []) {
  if (!node) return out;
  if (node.childNodes?.length) {
    for (const child of node.childNodes) attachmentsOf(child, inlineIds, out);
    return out;
  }
  const filename = node.dispositionParameters?.filename ?? node.parameters?.name;
  const isBody = /^text\/(plain|html)$/i.test(node.type) && node.disposition !== "attachment";
  const embedded = node.id && inlineIds.has(node.id.replace(/^<|>$/g, ""));
  if (node.part && !isBody && !embedded && (filename || node.disposition === "attachment" || node.type === "message/rfc822")) {
    out.push({
      part: node.part,
      filename: filename ?? (node.type === "message/rfc822" ? "ileti.eml" : `ek-${node.part}`),
      contentType: node.type,
      // IMAP reports the encoded size; base64 is a third bigger than the file.
      size: Math.round((node.size ?? 0) * (node.encoding?.toLowerCase() === "base64" ? 0.73 : 1)),
    });
  }
  return out;
}

const MAX_PARSED_SOURCE = 12_000_000;
const MAX_INLINE_IMAGES = 6_000_000;

const parsedAddresses = (value: AddressObject | AddressObject[] | undefined): Address[] =>
  (Array.isArray(value) ? value : value ? [value] : [])
    .flatMap((v) => v.value)
    .filter((a) => a.address)
    .map((a) => ({ name: a.name ?? "", address: a.address!.toLowerCase() }));

/** One message, read without marking it seen (the view marks it seen when it's actually shown). */
export async function getMessage(mailboxId: number, path: string, uid: number): Promise<MessageDetail | null> {
  return withImap(mailboxId, async (client) => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const head = await client.fetchOne(String(uid), { uid: true, flags: true, size: true, bodyStructure: true }, { uid: true });
      if (!head) return null;
      const size = head.size ?? 0;
      let source: Buffer | undefined;
      if (size <= MAX_PARSED_SOURCE) {
        source = (await client.fetchOne(String(uid), { source: true }, { uid: true }) || undefined)?.source;
      } else {
        // Very large (big attachments): read just the headers and the text parts.
        source = await textOnlySource(client, uid, head.bodyStructure);
      }
      const parsed = await simpleParser(source ?? Buffer.from(""), { skipImageLinks: true, skipTextLinks: true, skipTextToHtml: true });

      const inline = new Map<string, string>();
      let inlineBytes = 0;
      for (const a of parsed.attachments) {
        if (!a.contentId || !a.contentType.startsWith("image/") || !/^image\/(png|jpe?g|gif|webp)$/i.test(a.contentType)) continue;
        if (inlineBytes + a.size > MAX_INLINE_IMAGES) continue;
        inlineBytes += a.size;
        inline.set(a.contentId.replace(/^<|>$/g, ""), `data:${a.contentType};base64,${a.content.toString("base64")}`);
      }
      const html = typeof parsed.html === "string" && parsed.html.trim() ? sanitizeEmailHtml(parsed.html, inline) : null;
      const references = typeof parsed.references === "string" ? [parsed.references] : (parsed.references ?? []);

      return {
        mailboxId,
        path,
        uid,
        seen: head.flags?.has("\\Seen") ?? false,
        flagged: head.flags?.has("\\Flagged") ?? false,
        from: parsedAddresses(parsed.from),
        to: parsedAddresses(parsed.to),
        cc: parsedAddresses(parsed.cc),
        replyTo: parsedAddresses(parsed.replyTo),
        subject: parsed.subject ?? "",
        date: parsed.date ?? null,
        messageId: parsed.messageId ?? null,
        inReplyTo: parsed.inReplyTo ?? null,
        references,
        text: (parsed.text ?? "").trim(),
        html: html?.html ?? null,
        remoteImages: html?.remoteImages ?? 0,
        attachments: attachmentsOf(head.bodyStructure, new Set(inline.keys())),
      };
    } finally {
      lock.release();
    }
  });
}

/** Headers plus the text/plain and text/html parts of a message too big to download whole. */
async function textOnlySource(client: ImapFlow, uid: number, structure: MessageStructureObject | undefined) {
  const header = await client.fetchOne(String(uid), { headers: true }, { uid: true });
  const parts: { type: string; text: string }[] = [];
  const walk = async (node: MessageStructureObject | undefined) => {
    if (!node) return;
    if (node.childNodes) for (const child of node.childNodes) await walk(child);
    else if (node.part && /^text\/(plain|html)$/i.test(node.type) && node.disposition !== "attachment") {
      const { content } = await client.download(String(uid), node.part, { uid: true });
      if (content) parts.push({ type: node.type, text: (await streamToBuffer(content)).toString("utf8") });
    }
  };
  await walk(structure);
  const headers = (header && header.headers ? header.headers.toString("utf8") : "").replace(/^content-type:.*(\r?\n[ \t].*)*\r?\n/gim, "");
  const boundary = "prlc-text-only";
  const body = parts.map((p) => `--${boundary}\r\nContent-Type: ${p.type}; charset=utf-8\r\n\r\n${p.text}\r\n`).join("");
  return Buffer.from(`${headers.trim()}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${body}--${boundary}--\r\n`);
}

async function streamToBuffer(stream: NodeJS.ReadableStream, limit = 30_000_000) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    size += buf.length;
    if (size > limit) throw new Error("Ek çok büyük.");
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/** One attachment's bytes, decoded. */
export async function downloadAttachment(mailboxId: number, path: string, uid: number, part: string) {
  return withImap(mailboxId, async (client) => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const { meta, content } = await client.download(String(uid), part, { uid: true });
      if (!content) return null;
      return { filename: meta.filename ?? `ek-${part}`, contentType: meta.contentType ?? "application/octet-stream", data: await streamToBuffer(content) };
    } finally {
      lock.release();
    }
  });
}

/** The whole message, for forwarding its attachments. */
export async function getSource(mailboxId: number, path: string, uid: number) {
  return withImap(mailboxId, async (client) => {
    const lock = await client.getMailboxLock(path, { readOnly: true });
    try {
      const msg = await client.fetchOne(String(uid), { source: { maxLength: 30_000_000 } }, { uid: true });
      return msg && msg.source ? msg.source : null;
    } finally {
      lock.release();
    }
  });
}

export async function setFlag(mailboxId: number, path: string, uid: number, flag: "\\Seen" | "\\Flagged" | "\\Answered" | "$Forwarded", on: boolean) {
  await withImap(mailboxId, async (client) => {
    const lock = await client.getMailboxLock(path);
    try {
      if (on) await client.messageFlagsAdd(String(uid), [flag], { uid: true });
      else await client.messageFlagsRemove(String(uid), [flag], { uid: true });
    } finally {
      lock.release();
    }
  });
}

/**
 * Moves a message to a folder path or a special folder. Archive and Trash are created when missing. Gmail has
 * no Archive: archiving there means leaving INBOX for "All Mail".
 */
export async function moveMessage(mailboxId: number, path: string, uid: number, destination: string) {
  await withImap(mailboxId, async (client) => {
    let target: string;
    if (destination === "\\Archive") {
      target =
        (await resolveFolder(mailboxId, client, "\\Archive")) ??
        (await resolveFolder(mailboxId, client, "\\All")) ??
        (await ensureFolder(mailboxId, client, "\\Archive", "Archive"));
    } else if (destination === "\\Trash") {
      target = await ensureFolder(mailboxId, client, "\\Trash", "Trash");
    } else {
      const resolved = await resolveFolder(mailboxId, client, destination);
      if (!resolved) throw new Error("Klasör bulunamadı.");
      target = resolved;
    }
    if (target === path) return;
    const lock = await client.getMailboxLock(path);
    try {
      await client.messageMove(String(uid), target, { uid: true });
    } finally {
      lock.release();
    }
  });
}

/** Files a copy of a sent email in the mailbox's Sent folder (created if it doesn't exist), marked as read. */
export async function appendToSent(mailboxId: number, raw: Buffer) {
  await withImap(mailboxId, async (client) => {
    const sent = await ensureFolder(mailboxId, client, "\\Sent", "Sent");
    await client.append(sent, raw, ["\\Seen"], new Date());
  });
}

/** Folders a message can be moved to, from the cached list (no unread counts). */
export async function folderOptions(mailboxId: number) {
  return withImap(mailboxId, async (client) => {
    const list = await cachedFolders(mailboxId, client);
    return list
      .filter((f) => !f.flags.has("\\Noselect") && !f.flags.has("\\NonExistent"))
      .map((f) => {
        const special = (Object.keys(SPECIAL_FOLDERS) as SpecialFolder[]).find((s) => findSpecial(list, s)?.path === f.path);
        return { path: f.path, label: special ? SPECIAL_FOLDERS[special] : f.path };
      });
  });
}
