const dateFormat = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric" });
const dateTimeFormat = new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" });
const numberFormat = new Intl.NumberFormat("tr-TR");

export const formatDate = (d: Date | null) => (d ? dateFormat.format(d) : "—");
export const formatDateTime = (d: Date | null) => (d ? dateTimeFormat.format(d) : "—");
export const formatNumber = (n: number) => numberFormat.format(n);

/** One "what they do" line: the launch tagline, else the description from the product's own site. */
export const summaryOf = (p: { tagline: string | null; description: string | null }) =>
  p.tagline?.trim() || p.description?.trim() || null;

/** "2026-10-25" in local time, for <input type="date">. */
export const toDateInput = (d: Date | null) => (d ? d.toLocaleDateString("sv-SE") : "");
