// Turning a campaign template into the email a person reads. No server code, so the composer renders the same
// preview in the browser that the server later checks.
import { manualFills, renderTemplate, type PlaceholderValues } from "@/lib/campaigns";

const EMAIL_RE = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/;
export const isEmail = (value: string) => EMAIL_RE.test(value.trim());

const LEFTOVER_PLACEHOLDER = /\{\{\s*\w+\s*\}\}/g;

/** Problems with the email itself: empty parts, unfilled {{placeholders}}, the template's [fill-in] markers. */
export function contentProblems(subject: string, body: string, templateText: string | null): string[] {
  const problems: string[] = [];
  if (!subject.trim()) problems.push("Konu boş.");
  if (!body.trim()) problems.push("Metin boş.");
  const text = `${subject}\n${body}`;
  const leftover = [...new Set(text.match(LEFTOVER_PLACEHOLDER) ?? [])];
  if (leftover.length) problems.push(`Doldurulmamış alan: ${leftover.join(", ")}.`);
  // [Square brackets] from the template are parts to fill by hand. Without the template, any is suspicious.
  const markers = manualFills(text).filter((m) => templateText === null || templateText.includes(m));
  if (markers.length) problems.push(`Elle doldurulacak yer kaldı: ${markers.join(", ")}.`);
  return problems;
}

/** The campaign's sender name, else the first word of the mailbox's From name ("Tuna Akgün" → "Tuna"). */
export const senderNameOf = (campaignSender: string | null, mailboxFromName: string | null) =>
  campaignSender?.trim() || mailboxFromName?.trim().split(/\s+/)[0] || "";

/** "Re: <first subject>", so a follow-up threads under the first email in every client. */
export const followUpSubject = (firstSubject: string) => `Re: ${firstSubject.replace(/^((re|fwd?|aw|ynt)\s*:\s*)+/i, "")}`;

/**
 * Subject and body for one step. Follow-ups reuse the first email's subject so they stay in its thread;
 * the template's own subject only counts for step 1.
 */
export function renderEmail(
  template: { subject: string; body: string },
  values: PlaceholderValues,
  thread: { step: number; firstSubject: string | null },
) {
  return {
    subject:
      thread.step > 1 && thread.firstSubject ? followUpSubject(thread.firstSubject) : renderTemplate(template.subject, values),
    body: renderTemplate(template.body, values),
  };
}

export const wordCount = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
