// Campaign helpers shared by the server, client components and the mail code. No database access here, so
// client components can import it.

/** Cookie holding the id of the campaign the panel shows. */
export const CAMPAIGN_COOKIE = "prlc_campaign";

/** Largest list "add everything the filters match" takes in one go. */
export const MAX_FILTERED_ADD = 2000;

export const OUTREACH_STATUSES = {
  new: "Yeni",
  queued: "Sırada",
  contacted: "Mail atıldı",
  replied: "Yanıt geldi",
  not_interested: "İlgilenmiyor",
  skip: "Atlandı",
  bounced: "Geri döndü",
} as const;
export type OutreachStatus = keyof typeof OUTREACH_STATUSES;

export const isOutreachStatus = (value: string): value is OutreachStatus => value in OUTREACH_STATUSES;

export const PLACEHOLDERS = {
  first_name: "Kurucunun adı",
  product: "Ürün adı",
  note: "Ürüne dair notun",
  sender_name: "Gönderen adı",
  campaign: "Kampanya adı",
} as const;
export type Placeholder = keyof typeof PLACEHOLDERS;
export type PlaceholderValues = Record<Placeholder, string>;

// Mailbox names that belong to a role, not a person.
const ROLE_MAILBOXES = new Set(
  (
    "info hello hi hey contact contacts support help team admin office mail email sales press media marketing " +
    "billing accounts privacy legal security abuse noreply no-reply donotreply feedback founders founder " +
    "careers jobs hr partners partnership business enquiries inquiries general welcome ops dev developers " +
    "webmaster postmaster community social bonjour hola ciao hallo merhaba"
  ).split(" "),
);

/** "tuna.akgun@acme.com" → "Tuna". Null for role addresses (hello@, support@) and anything unlike a name. */
export function firstNameFromEmail(email: string | null): string | null {
  const local = email?.split("@")[0]?.toLowerCase();
  if (!local || ROLE_MAILBOXES.has(local)) return null;
  const first = local.split(/[._+-]/)[0];
  if (!/^\p{L}{2,20}$/u.test(first) || ROLE_MAILBOXES.has(first)) return null;
  return first[0].toLocaleUpperCase("en") + first.slice(1);
}

/** Values for a template's placeholders. Empty strings mean "unknown"; see missingPlaceholders. */
export function placeholderValues(row: {
  first_name: string | null;
  contact_email: string | null;
  product: string;
  notes: string | null;
  sender_name: string | null;
  campaign: string;
}): PlaceholderValues {
  return {
    first_name: row.first_name?.trim() || firstNameFromEmail(row.contact_email) || "there",
    product: row.product.trim(),
    note: row.notes?.trim() ?? "",
    sender_name: row.sender_name?.trim() ?? "",
    campaign: row.campaign.trim(),
  };
}

const PLACEHOLDER_RE = /\{\{\s*(\w+)\s*\}\}/g;

/** Fills {{placeholders}}. Unknown names and empty values are left as written, so they stay visible. */
export function renderTemplate(text: string, values: PlaceholderValues): string {
  return text.replace(PLACEHOLDER_RE, (match, name: string) =>
    name in values && values[name as Placeholder] ? values[name as Placeholder] : match,
  );
}

/** Placeholders in the text that renderTemplate can't fill. An email with any of these shouldn't be sent. */
export function missingPlaceholders(text: string, values: PlaceholderValues): string[] {
  const missing = new Set<string>();
  for (const [, name] of text.matchAll(PLACEHOLDER_RE)) {
    if (!(name in values) || !values[name as Placeholder]) missing.add(name);
  }
  return [...missing];
}

/** [Square-bracket] parts a template asks to fill by hand, e.g. "[summary link]". */
export const manualFills = (text: string) => [...new Set(text.match(/\[[^\]\n]{1,80}\]/g) ?? [])];
