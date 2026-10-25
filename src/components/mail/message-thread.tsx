import { Suspense } from "react";
import {
  markHandledAction,
  sendNowAction,
  suppressAction,
  unscheduleAction,
} from "@/app/mail/actions";
import { formatDateTime } from "@/lib/format";
import { splitQuoted } from "@/mail/classify";
import { getThread, type ThreadMessage } from "@/mail/queries";
import { SubmitButton } from "./buttons";
import { dangerButton, secondaryButton } from "./styles";

/** Every email of one outreach row, sent and received, oldest first. Loads its own data inside Suspense. */
export function MessageThread({ outreachId }: { outreachId: number }) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-400">Yazışma yükleniyor…</p>}>
      <Thread outreachId={outreachId} />
    </Suspense>
  );
}

async function Thread({ outreachId }: { outreachId: number }) {
  const messages = await getThread(outreachId);
  if (messages.length === 0) return <p className="text-sm text-zinc-500">Henüz gönderilen ya da gelen e-posta yok.</p>;
  return (
    <ol className="space-y-3">
      {messages.map((m) => (
        <li key={m.id}>
          <MessageItem m={m} />
        </li>
      ))}
    </ol>
  );
}

const CLASSIFICATION: Record<NonNullable<ThreadMessage["classification"]>, { label: string; className: string }> = {
  reply: { label: "Yanıt", className: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" },
  opt_out: { label: "İstemiyor", className: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200" },
  auto_reply: { label: "Otomatik yanıt", className: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
  bounce: { label: "Geri döndü", className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" },
};

const OUT_STATUS: Partial<Record<ThreadMessage["status"], { label: string; className: string }>> = {
  sent: { label: "Gönderildi", className: "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-300" },
  scheduled: { label: "Sırada", className: "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300" },
  failed: { label: "Gönderilemedi", className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" },
  bounced: { label: "Geri döndü", className: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" },
};

const STEP_LABELS: Record<number, string> = { 1: "İlk e-posta", 2: "1. takip", 3: "2. takip" };

export function Badge({ label, className }: { label: string; className: string }) {
  return <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${className}`}>{label}</span>;
}

/** One email, with its status and what can be done about it. Also used by the /mail page. */
export function MessageItem({ m, compact = false }: { m: ThreadMessage; compact?: boolean }) {
  const incoming = m.direction === "in";
  const badge = incoming ? (m.classification ? CLASSIFICATION[m.classification] : null) : OUT_STATUS[m.status];
  const when = m.sent_at ?? m.received_at ?? m.scheduled_at;
  const { fresh, quoted } = incoming ? splitQuoted(m.body_text) : { fresh: m.body_text, quoted: "" };
  const unhandled = incoming && !m.handled_at;

  return (
    <article
      className={`rounded-lg border px-3 py-2.5 text-sm ${
        incoming
          ? "border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900/60"
          : "border-zinc-200 dark:border-zinc-800"
      } ${unhandled ? "ring-1 ring-amber-300 dark:ring-amber-800" : ""}`}
    >
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
        <span className="font-medium text-zinc-700 dark:text-zinc-300">{incoming ? "Gelen" : "Giden"}</span>
        {!incoming && m.step && <span>{STEP_LABELS[m.step]}</span>}
        {badge && <Badge {...badge} />}
        <span className="font-mono">
          {m.from_email} → {m.to_email}
        </span>
        <span className="ml-auto">
          {m.status === "scheduled" ? `gönderim ${formatDateTime(m.scheduled_at)}` : formatDateTime(when)}
        </span>
      </header>
      <p className="mt-1.5 font-medium">{m.subject}</p>
      <p className={`mt-1 whitespace-pre-wrap text-zinc-700 dark:text-zinc-300 ${compact ? "line-clamp-6" : ""}`}>
        {fresh || <span className="text-zinc-400">(boş)</span>}
      </p>
      {quoted && !compact && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-zinc-400">Alıntıyı göster</summary>
          <p className="mt-1 whitespace-pre-wrap text-xs text-zinc-500">{quoted}</p>
        </details>
      )}
      {m.error && <p className="mt-1 text-xs text-red-700 dark:text-red-300">{m.error}</p>}
      {m.classification === "bounce" && (
        <p className="mt-1 text-xs text-zinc-500">Adres engellendi; bu kişiye bir daha e-posta gitmez.</p>
      )}

      <MessageActions m={m} />
    </article>
  );
}

function MessageActions({ m }: { m: ThreadMessage }) {
  if (m.direction === "out" && m.status === "scheduled") {
    return (
      <div className="mt-2 flex gap-2">
        <form action={sendNowAction.bind(null, m.id)}>
          <SubmitButton pendingLabel="Gönderiliyor…" className={secondaryButton}>
            Şimdi gönder
          </SubmitButton>
        </form>
        <form action={unscheduleAction.bind(null, m.id)}>
          <SubmitButton className={secondaryButton}>Onayı geri al</SubmitButton>
        </form>
      </div>
    );
  }
  if (m.direction !== "in" || m.handled_at) return null;
  if (m.classification === "opt_out" && !m.suppressed) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="text-xs text-amber-800 dark:text-amber-300">Bir daha yazılmasın istiyor gibi.</span>
        <form action={suppressAction.bind(null, m.id)}>
          <SubmitButton className={dangerButton}>Adresi engelle</SubmitButton>
        </form>
        <form action={markHandledAction.bind(null, m.id)}>
          <SubmitButton className={secondaryButton}>Hayır, engelleme</SubmitButton>
        </form>
      </div>
    );
  }
  return (
    <form action={markHandledAction.bind(null, m.id)} className="mt-2">
      <SubmitButton className={secondaryButton}>Gördüm</SubmitButton>
    </form>
  );
}
