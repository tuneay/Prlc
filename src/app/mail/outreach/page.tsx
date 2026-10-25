import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  approveDraftsAction,
  deleteDraftAction,
  draftFollowupsAction,
  syncNowAction,
} from "@/app/mail/actions";
import { SubmitButton } from "@/components/mail/buttons";
import { Marked } from "@/components/mail/marked";
import { MailTabs } from "@/components/mail/mail-tabs";
import { Badge, MessageItem } from "@/components/mail/message-thread";
import { card, primaryButton, secondaryButton, sectionTitle } from "@/components/mail/styles";
import { formatDateTime } from "@/lib/format";
import { getMailOverview, type DraftItem } from "@/mail/queries";
import { wordCount } from "@/mail/render";

export const metadata: Metadata = { title: "Outreach · Posta · PrLc" };

const STEP_LABELS: Record<number, string> = { 1: "İlk e-posta", 2: "1. takip", 3: "2. takip" };

/** Outreach mail: drafts to approve, the send queue, answers to outreach and recent outreach sends. */
export default function OutreachMailPage() {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
      <MailTabs active="outreach" />
      <Suspense fallback={<p className="py-10 text-center text-sm text-zinc-400">Yükleniyor…</p>}>
        <Overview />
      </Suspense>
    </main>
  );
}

async function Overview() {
  const { drafts, scheduled, inbox, recent, mailboxes, followups } = await getMailOverview();
  const ready = drafts.filter((d) => d.problems.length === 0);
  const newIncoming = inbox.filter((m) => !m.handled_at).length;
  const staleSync = mailboxes.some((mb) => mb.sync_stale);

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <header className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <p className="text-sm text-zinc-500">
            Kampanya e-postaları: onay bekleyen taslaklar, gönderim sırası ve outreach&apos;e gelen yanıtlar.
          </p>
          <form action={syncNowAction}>
            <SubmitButton pendingLabel="Okunuyor…" className={secondaryButton} disabled={mailboxes.length === 0}>
              Yanıtları şimdi kontrol et
            </SubmitButton>
          </form>
        </div>
        {mailboxes.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Henüz posta kutusu yok.{" "}
            <Link href="/settings/mailboxes" className="font-medium text-zinc-900 underline dark:text-zinc-100">
              Bir tane bağla
            </Link>
            , sonra bir ürünün sayfasından ilk e-postayı yaz.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2 text-xs">
            {mailboxes.map((mb) => (
              <li key={mb.id} className={`${card} px-2.5 py-1.5`}>
                <span className="font-mono">{mb.from_email}</span>
                <span className="text-zinc-500">
                  {" "}
                  · {mb.sent_24h}/{mb.daily_limit} son 24 saat
                  {mb.paused && " · duraklatıldı"}
                  {" · "}okundu {formatDateTime(mb.last_synced_at)}
                </span>
                {mb.last_error && <span className="block text-red-700 dark:text-red-300">{mb.last_error}</span>}
              </li>
            ))}
          </ul>
        )}
        {mailboxes.length > 0 && staleSync && (
          <p className="text-xs text-zinc-500">
            Onaylanan e-postaları ve gelen kutusu okumayı worker yapar: <code>npm run prlc -- worker</code> ya da yalnızca posta için{" "}
            <code>npm run prlc -- mail run</code>. Gelen kutusu yarım saatten uzun süredir okunmadıysa çalışmıyor olabilir.
          </p>
        )}
      </header>

      <section>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className={sectionTitle}>
            Onay bekleyen taslaklar {drafts.length > 0 && <span className="font-normal">({drafts.length})</span>}
          </h2>
          {followups.due > 0 && (
            <form action={draftFollowupsAction} className="flex items-center gap-2 text-xs text-zinc-500">
              {followups.due} kişinin takibi geldi
              {followups.no_template > 0 && <>, {followups.no_template} tanesinin kampanyasında o adımın şablonu yok</>}
              <SubmitButton pendingLabel="Hazırlanıyor…" className={secondaryButton}>
                Takip taslaklarını hazırla
              </SubmitButton>
            </form>
          )}
        </div>
        {drafts.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Taslak yok. Ürün sayfasındaki e-posta alanından taslak kaydedebilirsin; zamanı gelen takipler de buraya taslak
            olarak düşer.
          </p>
        ) : (
          <form action={approveDraftsAction} className="space-y-3">
            <p className="text-xs text-zinc-500">
              Her birini oku ve göndermek istediklerini işaretle. Onaylananlar her posta kutusundan birkaç dakika arayla, günlük
              limit içinde gider.
            </p>
            {drafts.map((d) => (
              <DraftCard key={d.id} d={d} />
            ))}
            <div className="sticky bottom-0 flex items-center gap-3 border-t border-zinc-200 bg-white/90 py-2 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/90">
              <SubmitButton pendingLabel="Onaylanıyor…" className={primaryButton} disabled={ready.length === 0}>
                İşaretlenenleri onayla
              </SubmitButton>
              <span className="text-xs text-zinc-500">
                {ready.length} taslak gönderilmeye hazır{drafts.length > ready.length && `, ${drafts.length - ready.length} tanesinde düzeltilecek bir şey var`}.
              </span>
            </div>
          </form>
        )}
      </section>

      <section>
        <h2 className={sectionTitle}>Sırada {scheduled.length > 0 && <span className="font-normal">({scheduled.length})</span>}</h2>
        {scheduled.length === 0 ? (
          <p className="text-sm text-zinc-500">Onaylanmış, gönderilmeyi bekleyen e-posta yok.</p>
        ) : (
          <ul className="space-y-2">
            {scheduled.map((m) => (
              <li key={m.id}>
                <Context m={m} />
                <MessageItem m={m} compact />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className={sectionTitle}>
          Outreach&apos;e gelenler {newIncoming > 0 && <span className="font-normal">({newIncoming} yeni)</span>}
        </h2>
        {inbox.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz yanıt yok. Yanıtlar, otomatik cevaplar ve geri dönen e-postalar burada görünür.</p>
        ) : (
          <ul className="space-y-2">
            {inbox.map((m) => (
              <li key={m.id}>
                <Context m={m} />
                <MessageItem m={m} compact />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className={sectionTitle}>Son gönderilenler</h2>
        {recent.length === 0 ? (
          <p className="text-sm text-zinc-500">Henüz gönderilen e-posta yok.</p>
        ) : (
          <div className={`${card} overflow-x-auto`}>
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
                <tr>
                  <th className="px-3 py-2 font-medium">Ürün</th>
                  <th className="px-3 py-2 font-medium">Adım</th>
                  <th className="px-3 py-2 font-medium">Kime</th>
                  <th className="px-3 py-2 font-medium">Konu</th>
                  <th className="px-3 py-2 font-medium">Gönderildi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {recent.map((m) => (
                  <tr key={m.id}>
                    <td className="px-3 py-2">
                      <Link href={`/mail/${m.outreach_id}`} className="font-medium hover:underline">
                        {m.product}
                      </Link>
                      <span className="block text-xs text-zinc-400">{m.campaign}</span>
                    </td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-zinc-500">
                      {m.step && STEP_LABELS[m.step]}
                      {m.status === "bounced" && (
                        <>
                          {" "}
                          <Badge label="Geri döndü" className="bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-300" />
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs">{m.to_email}</td>
                    <td className="max-w-xs truncate px-3 py-2">{m.subject}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap text-zinc-500">{formatDateTime(m.sent_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function Context({ m }: { m: { outreach_id: number; product: string; campaign: string } }) {
  return (
    <p className="mb-1 text-xs text-zinc-500">
      <Link href={`/mail/${m.outreach_id}`} className="font-medium text-zinc-800 hover:underline dark:text-zinc-200">
        {m.product}
      </Link>{" "}
      · {m.campaign}
    </p>
  );
}

function DraftCard({ d }: { d: DraftItem }) {
  const ok = d.problems.length === 0;
  return (
    <article className={`${card} p-3 text-sm ${ok ? "" : "border-amber-300 dark:border-amber-800"}`}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label className={`flex items-center gap-2 ${ok ? "cursor-pointer" : "opacity-50"}`}>
          <input type="checkbox" name="id" value={d.id} disabled={!ok} className="size-4" />
          <span className="font-medium">{d.product}</span>
        </label>
        <span className="text-xs text-zinc-500">
          {d.campaign} · {d.step && STEP_LABELS[d.step]}
          {d.status === "failed" && " · gönderilemedi"}
        </span>
        <span className="ml-auto flex items-center gap-2">
          <Link href={`/mail/${d.outreach_id}`} className={secondaryButton}>
            Düzenle
          </Link>
          <SubmitButton formAction={deleteDraftAction.bind(null, d.id)} className={secondaryButton}>
            Sil
          </SubmitButton>
        </span>
      </header>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 text-xs text-zinc-600 dark:text-zinc-400">
        <dt>Kimden</dt>
        <dd>{d.mailbox ? `${d.mailbox_name} <${d.mailbox}>` : "— (posta kutusu seçilmedi)"}</dd>
        <dt>Kime</dt>
        <dd className="font-mono">{d.to_email || "—"}</dd>
        <dt>Konu</dt>
        <dd className="font-medium text-zinc-900 dark:text-zinc-100">
          <Marked text={d.subject} />
        </dd>
      </dl>
      <p className="mt-2 border-t border-zinc-100 pt-2 whitespace-pre-wrap dark:border-zinc-800">
        <Marked text={d.body_text} />
      </p>
      <p className="mt-1 text-xs text-zinc-400">{wordCount(d.body_text)} kelime</p>
      {d.problems.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs text-red-700 dark:text-red-300">
          {d.problems.map((p) => (
            <li key={p}>• {p}</li>
          ))}
        </ul>
      )}
      {d.error && ok && <p className="mt-1 text-xs text-red-700 dark:text-red-300">Son deneme: {d.error}</p>}
    </article>
  );
}
