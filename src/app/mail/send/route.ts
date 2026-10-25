import { parseOpen } from "@/components/mail/inbox-url";
import { sendEmail, type ComposeMode } from "@/mail/outbox";

// Sends an email written in the mail client. A route handler rather than a server action because server
// actions cap request bodies at 1 MB and attachments are larger. Like the actions, there's no login check
// (PrLc runs locally for one person), but cross-site posts are refused.

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ ok: false, error: "Bu istek PrLc'nin kendi sayfasından gelmedi." }, { status: 403 });
  const form = await request.formData();
  const field = (key: string) => String(form.get(key) ?? "");

  const mailboxId = Number(field("mailbox_id"));
  if (!Number.isInteger(mailboxId) || mailboxId <= 0) return Response.json({ ok: false, error: "Gönderen posta kutusu seç." });
  const mode = field("mode") as ComposeMode;
  const ref = parseOpen(field("ref"));
  const files = form.getAll("attachments").filter((f): f is File => f instanceof File && f.size > 0);

  const result = await sendEmail({
    mailboxId,
    to: field("to"),
    cc: field("cc"),
    bcc: field("bcc"),
    subject: field("subject"),
    text: field("body"),
    original:
      ref && (mode === "reply" || mode === "all" || mode === "forward")
        ? { mailboxId: ref.box, path: ref.path, uid: ref.uid, mode, withAttachments: field("forward_attachments") === "true" }
        : undefined,
    attachments: await Promise.all(
      files.map(async (f) => ({
        filename: f.name,
        contentType: f.type || "application/octet-stream",
        content: Buffer.from(await f.arrayBuffer()),
      })),
    ),
    allowSuppressed: field("allow_suppressed") === "true",
  });
  return Response.json(result);
}
