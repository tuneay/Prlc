// Reading incoming mail: which part is new, whether it's an out-of-office, a "no thanks", or a bounce report.
// No server code here, so the thread view can split quotes the same way.

/** Header lines as returned by IMAP (`headers: [...]`), unfolded, keyed by lowercase name. */
export function parseHeaderBlock(raw: Buffer | string | undefined): Map<string, string> {
  const headers = new Map<string, string>();
  const text = (raw ?? "").toString("utf8").replace(/\r?\n[ \t]+/g, " ");
  for (const line of text.split(/\r?\n/)) {
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const name = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    headers.set(name, headers.has(name) ? `${headers.get(name)} ${value}` : value);
  }
  return headers;
}

/** Every <message-id> in a header value or a whole message source. */
export const messageIdsIn = (text: string | undefined) => text?.match(/<[^<>\s]+@[^<>\s]+>/g) ?? [];

const QUOTE_START = [
  /^On .{4,200}(wrote|écrit|schrieb|escribió|scritto):?\s*$/i,
  /^.{4,200}(tarihinde|tarafından).{0,200}(yazdı|şunu yazdı):?\s*$/i,
  /^Am .{4,200}schrieb .{1,200}:\s*$/i,
  /^Le .{4,200}a écrit\s*:\s*$/i,
  /^-{2,}\s*(Original Message|Orijinal ileti|Ursprüngliche Nachricht|Message d'origine)\s*-{2,}/i,
  /^_{10,}\s*$/,
  /^(From|Kimden|Von|De):\s.+/i,
];

/** The reply's own text and the quoted history below it ("On … wrote:", "> …"). */
export function splitQuoted(text: string): { fresh: string; quoted: string } {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  let cut = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    // Gmail wraps a long "On …, Name <a@b> wrote:" over two lines.
    const joined = i + 1 < lines.length ? `${line} ${lines[i + 1].trim()}` : line;
    if (QUOTE_START.some((re) => re.test(line)) || (/^On\s/i.test(line) && QUOTE_START[0].test(joined))) {
      cut = i;
      break;
    }
    if (line.startsWith(">") && lines.slice(i).every((l) => !l.trim() || l.trim().startsWith(">"))) {
      cut = i;
      break;
    }
  }
  return { fresh: lines.slice(0, cut).join("\n").trim(), quoted: lines.slice(cut).join("\n").trim() };
}

const AUTO_SUBJECT =
  /^\s*(auto(matic)?[\s-]*(reply|response|antwort)|out of (the )?office|ooo\b|abwesen|otomatik (yanıt|cevap)|ofis dışında|réponse automatique|respuesta automática|i('m| am) (currently )?(out|away))/i;

/** Out-of-office and other machine answers. They don't count as a reply. */
export function isAutoReply(headers: Map<string, string>, subject: string) {
  const autoSubmitted = headers.get("auto-submitted")?.toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (headers.has("x-autoreply") || headers.has("x-autorespond") || headers.has("x-autoreply-from")) return true;
  if (/^(auto_reply|bulk|junk)$/i.test(headers.get("precedence") ?? "")) return true;
  return AUTO_SUBJECT.test(subject);
}

const OPT_OUT = [
  /\b(unsubscribe|opt[\s-]?out|remove me|take me off|not interested|no,? thanks?\b|no,? thank you|please stop|stop (e-?mailing|emailing|contacting|writing|messaging))/i,
  /\bdo ?n[o’']?t (e-?mail|contact|write to|message) (me|us)\b/i,
  /(ilgilenmiyorum|ilgilenmiyoruz|listeden (çıkar|sil)|bir daha (yazma|yazmayın|mail atma)|rahatsız etmeyin|istemiyorum|hayır,? teşekkürler)/i,
];

/**
 * A clear "no": the founder asked not to be written to, or answered just "no" as the follow-up invites.
 * Only a suggestion; the user confirms before the address is suppressed.
 */
export function looksLikeOptOut(fresh: string, subject: string) {
  if (/^\s*unsubscribe\s*$/i.test(subject)) return true;
  const text = fresh
    .split("\n")
    .filter((l) => !/^(sent from my|get outlook for|iphone'umdan gönderildi)/i.test(l.trim()))
    .join("\n")
    .trim();
  if (/^(no|nope|hayır|yok)[.!]*$/i.test(text.split("\n")[0]?.trim() ?? "") && text.length < 120) return true;
  return OPT_OUT.some((re) => re.test(text.slice(0, 600)));
}

const DAEMON = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const BOUNCE_SUBJECT =
  /(undeliver|undelivered|delivery (status notification|failure|has failed|incomplete)|returned mail|failure notice|mail delivery (failed|subsystem)|could not be delivered|teslim edilemedi)/i;

/** A delivery report (DSN) or a non-standard bounce from a mail server. */
export function looksLikeBounce(from: string, subject: string, contentType: string) {
  if (/multipart\/report/i.test(contentType) && /delivery-status/i.test(contentType)) return true;
  return DAEMON.test(from) || (BOUNCE_SUBJECT.test(subject) && /daemon|postmaster|mailer/i.test(from));
}

/**
 * Whether the bounce report says delivery failed for good. "Action: delayed" and 4.x.x codes are temporary;
 * reports without DSN fields count as failed when the subject says so.
 */
export function isPermanentBounce(source: string, subject: string) {
  const actions = [...source.matchAll(/^Action:\s*(\w+)/gim)].map((m) => m[1].toLowerCase());
  const statuses = [...source.matchAll(/^Status:\s*(\d)\.\d{1,3}\.\d{1,3}/gim)].map((m) => m[1]);
  if (actions.includes("failed") || statuses.includes("5")) return true;
  if (actions.length || statuses.length) return false;
  return BOUNCE_SUBJECT.test(subject);
}
