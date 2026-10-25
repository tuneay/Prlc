import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ComposeForm, type ComposeDefaults } from "@/components/mail/compose-form";
import { parseOpen } from "@/components/mail/inbox-url";
import { MailTabs } from "@/components/mail/mail-tabs";
import { listMailboxes } from "@/mail/mailboxes";
import type { ComposeMode } from "@/mail/outbox";
import { getMessage, type Address, type MessageDetail } from "@/mail/reader";
import { describeError } from "@/mail/transport";

export const metadata: Metadata = { title: "Yeni e-posta · PrLc" };

/** /mail/compose?mode=reply|all|forward&ref=<box:uid:path>&back=…, or ?to=…&subject=… for a new email. */
export default function ComposePage({ searchParams }: PageProps<"/mail/compose">) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
      <MailTabs active="compose" />
      <div className="mx-auto max-w-3xl">
        <Suspense fallback={<p className="py-10 text-center text-sm text-zinc-400">Yükleniyor…</p>}>
          <Compose searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
const addressText = (a: Address) => (a.name ? `${a.name} <${a.address}>` : a.address);
const bareSubject = (s: string) => s.replace(/^((re|fwd?|aw|ynt|ilt)\s*:\s*)+/i, "");
const quoteDate = new Intl.DateTimeFormat("en-US", { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const MAX_QUOTE = 20_000;

/** The reply's starting text: an empty line to write in, then the original quoted the way mail clients do. */
function replyBody(m: MessageDetail) {
  const who = m.from[0] ? addressText(m.from[0]) : "";
  const when = m.date ? `On ${quoteDate.format(m.date)}, ` : "";
  const quoted = m.text.slice(0, MAX_QUOTE).split("\n").map((l) => `> ${l}`.trimEnd()).join("\n");
  return `\n\n${when}${who} wrote:\n${quoted}`;
}

function forwardBody(m: MessageDetail) {
  return [
    "",
    "",
    "---------- Forwarded message ---------",
    `From: ${m.from.map(addressText).join(", ")}`,
    m.date ? `Date: ${quoteDate.format(m.date)}` : null,
    `Subject: ${m.subject}`,
    `To: ${m.to.map(addressText).join(", ")}`,
    m.cc.length ? `Cc: ${m.cc.map(addressText).join(", ")}` : null,
    "",
    m.text.slice(0, MAX_QUOTE),
  ]
    .filter((l) => l !== null)
    .join("\n");
}

async function Compose({ searchParams }: Pick<PageProps<"/mail/compose">, "searchParams">) {
  const p = await searchParams;
  const mailboxes = await listMailboxes();
  if (mailboxes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-zinc-500">
        Göndermek için önce bir{" "}
        <Link href="/settings/mailboxes" className="font-medium text-zinc-900 underline dark:text-zinc-100">
          posta kutusu bağla
        </Link>
        .
      </p>
    );
  }
  const requested = one(p.mode);
  const ref = parseOpen(one(p.ref));
  const mode: ComposeMode = ref && (requested === "reply" || requested === "all" || requested === "forward") ? requested : "new";
  const backParam = one(p.back);
  const back = backParam.startsWith("/mail") || backParam.startsWith("/products/") ? backParam : "/mail";
  const fromParam = Number(one(p.from));

  const defaults: ComposeDefaults = {
    mailboxId: mailboxes.find((m) => m.id === (ref?.box ?? fromParam))?.id ?? mailboxes[0].id,
    to: one(p.to),
    cc: "",
    subject: one(p.subject),
    body: "",
  };
  let originalAttachments = 0;
  let heading = "Yeni e-posta";

  if (ref && mode !== "new") {
    let message: MessageDetail | null;
    try {
      message = await getMessage(ref.box, ref.path, ref.uid);
    } catch (err) {
      return <p className="text-sm text-red-700 dark:text-red-300">Yanıtlanacak e-posta okunamadı: {describeError(err)}</p>;
    }
    if (!message) return <p className="text-sm text-zinc-500">Yanıtlanacak e-posta artık bulunamıyor.</p>;
    const own = new Set(mailboxes.map((m) => m.from_email));
    // Answering something you sent yourself (from Sent) goes to its recipients, not back to you.
    const sender = message.from[0];
    const replyTo = sender && own.has(sender.address) ? message.to : message.replyTo.length ? message.replyTo : message.from;
    if (mode === "forward") {
      defaults.subject = `Fwd: ${bareSubject(message.subject)}`;
      defaults.body = forwardBody(message);
      originalAttachments = message.attachments.length;
      heading = "İlet";
    } else {
      defaults.to = replyTo.map(addressText).join(", ");
      defaults.subject = `Re: ${bareSubject(message.subject)}`;
      defaults.body = replyBody(message);
      heading = mode === "all" ? "Tümünü yanıtla" : "Yanıtla";
      if (mode === "all") {
        const taken = new Set([...own, ...replyTo.map((a) => a.address)]);
        defaults.cc = [...message.to, ...message.cc]
          .filter((a) => !taken.has(a.address) && (taken.add(a.address), true))
          .map(addressText)
          .join(", ");
      }
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between">
        <h1 className="text-lg font-semibold tracking-tight">{heading}</h1>
        <Link href={back} className="text-sm text-zinc-500 hover:underline">
          ← Geri
        </Link>
      </div>
      <ComposeForm
        mailboxes={mailboxes.map(({ id, label, from_name, from_email }) => ({ id, label, from_name, from_email }))}
        defaults={defaults}
        mode={mode}
        refValue={ref ? one(p.ref) : null}
        back={back}
        originalAttachments={originalAttachments}
      />
    </div>
  );
}
