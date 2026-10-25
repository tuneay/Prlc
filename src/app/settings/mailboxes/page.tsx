import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { deleteMailboxAction, setMailboxLimitAction, setMailboxPausedAction } from "@/app/mail/actions";
import { ConfirmButton, SubmitButton } from "@/components/mail/buttons";
import { MailboxForm, TestMailboxButton } from "@/components/mail/mailbox-form";
import { card, dangerButton, inputClass, secondaryButton, sectionTitle } from "@/components/mail/styles";
import { formatDateTime } from "@/lib/format";
import { hasSecretKey } from "@/mail/crypto";
import { listMailboxes, type Mailbox } from "@/mail/mailboxes";

export const metadata: Metadata = { title: "Posta kutuları · PrLc" };

export default function MailboxesPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-5">
      <div className="flex items-baseline justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight">Posta kutuları</h1>
        <Link href="/mail" className="text-sm text-zinc-500 hover:underline">
          Posta →
        </Link>
      </div>

      <Suspense fallback={<p className="text-sm text-zinc-400">Yükleniyor…</p>}>
        <MailboxList />
      </Suspense>

      <section className="space-y-1.5 text-sm text-zinc-600 dark:text-zinc-400">
        <h2 className={sectionTitle}>Teslim edilebilirlik</h2>
        <p>
          Soğuk e-postayı ana alan adından değil, ona benzeyen ayrı bir alan adından gönder (ör. upvera.co yerine
          tryupvera.com). Şikâyet olursa ana alan adının itibarı etkilenmez.
        </p>
        <p>
          Alan adında SPF, DKIM ve DMARC kayıtları olmalı. Google ve Yahoo bunları olmayan göndericileri spam&apos;e atıyor.
          Sağlayıcının yönetim panelindeki DNS adımlarını izle.
        </p>
        <p>
          Yeni bir posta kutusuyla günde birkaç düzine e-postayla başla. Takipler dahil kişi başına en fazla 3 e-posta gider.
          İçerik düz metin, takip pikseli ya da link takibi yok. Ayrıntılar README&apos;de.
        </p>
      </section>
    </main>
  );
}

async function MailboxList() {
  const mailboxes = await listMailboxes();
  return (
    <section className="space-y-3">
      {!hasSecretKey() && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950 dark:text-red-200">
          PRLC_SECRET_KEY tanımlı değil. Şifreler bu anahtarla şifrelenir: <code>openssl rand -base64 32</code> çıktısını
          .env.local&apos;e <code>PRLC_SECRET_KEY=</code> olarak ekle ve sunucuyu yeniden başlat.
        </p>
      )}
      {mailboxes.length === 0 ? (
        <p className="text-sm text-zinc-500">Henüz bağlı posta kutusu yok.</p>
      ) : (
        mailboxes.map((mb) => <MailboxCard key={mb.id} mb={mb} />)
      )}

      <div className="pt-5">
        <h2 className={sectionTitle}>Posta kutusu bağla</h2>
        <div className={`${card} p-4`}>
          {/* A new key once a mailbox is added, so the form starts empty again. */}
          <MailboxForm key={mailboxes.map((mb) => mb.id).join(",")} />
        </div>
      </div>
    </section>
  );
}

function MailboxCard({ mb }: { mb: Mailbox }) {
  const full = mb.sent_24h >= mb.daily_limit;
  return (
    <article className={`${card} space-y-3 p-4`}>
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="font-medium">{mb.label}</h3>
        <span className="font-mono text-sm text-zinc-600 dark:text-zinc-400">
          {mb.from_name} &lt;{mb.from_email}&gt;
        </span>
        <span
          className={`ml-auto rounded px-1.5 py-0.5 text-[11px] font-medium ${
            mb.paused
              ? "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
          }`}
        >
          {mb.paused ? "Duraklatıldı" : "Gönderime açık"}
        </span>
      </header>

      <div>
        <div className="flex items-baseline justify-between text-xs text-zinc-500">
          <span>
            Son 24 saatte gönderilen: <strong className="text-zinc-900 dark:text-zinc-100">{mb.sent_24h}</strong> /{" "}
            {mb.daily_limit}
            {mb.scheduled > 0 && <> · {mb.scheduled} e-posta sırada</>}
          </span>
          {full && mb.frees_at && <span>Limit {formatDateTime(mb.frees_at)} itibarıyla açılır</span>}
        </div>
        <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-100 dark:bg-zinc-800">
          <div
            className={`h-full ${full ? "bg-amber-500" : "bg-zinc-900 dark:bg-zinc-100"}`}
            style={{ width: `${Math.min(100, (mb.sent_24h / mb.daily_limit) * 100)}%` }}
          />
        </div>
      </div>

      <p className="text-xs text-zinc-500">
        SMTP {mb.smtp_host}:{mb.smtp_port} {mb.smtp_secure ? "TLS" : "STARTTLS"} · IMAP {mb.imap_host}:{mb.imap_port}{" "}
        {mb.imap_secure ? "TLS" : "STARTTLS"} · kullanıcı <span className="font-mono">{mb.username}</span>
        {mb.append_sent && " · gönderilenler IMAP ile kaydedilir"} · gelen kutusu son okundu {formatDateTime(mb.last_synced_at)}
      </p>
      {mb.last_error && <p className="text-sm text-red-700 dark:text-red-300">{mb.last_error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <TestMailboxButton id={mb.id} />
        <form action={setMailboxPausedAction.bind(null, mb.id, !mb.paused)}>
          <SubmitButton className={secondaryButton}>{mb.paused ? "Gönderime aç" : "Duraklat"}</SubmitButton>
        </form>
        <form action={setMailboxLimitAction.bind(null, mb.id)} className="flex items-center gap-1.5">
          <input
            name="daily_limit"
            type="number"
            min={1}
            max={500}
            defaultValue={mb.daily_limit}
            aria-label="Günlük limit"
            className={`w-20 ${inputClass}`}
          />
          <SubmitButton className={`whitespace-nowrap ${secondaryButton}`}>Limiti kaydet</SubmitButton>
        </form>
        <form action={deleteMailboxAction.bind(null, mb.id)} className="ml-auto">
          <ConfirmButton
            message={`${mb.from_email} kaldırılsın mı? Sıradaki e-postaları taslağa döner; gönderilmiş ve gelen e-postalar kalır.`}
            className={dangerButton}
          >
            Kaldır
          </ConfirmButton>
        </form>
      </div>

      <details>
        <summary className="cursor-pointer text-xs text-zinc-500">Bilgileri ya da şifreyi güncelle</summary>
        <div className="mt-3">
          <MailboxForm
            initial={{
              label: mb.label,
              from_name: mb.from_name,
              from_email: mb.from_email,
              username: mb.username,
              smtp: { host: mb.smtp_host, port: mb.smtp_port, secure: mb.smtp_secure },
              imap: { host: mb.imap_host, port: mb.imap_port, secure: mb.imap_secure },
              daily_limit: mb.daily_limit,
              append_sent: mb.append_sent,
            }}
          />
        </div>
      </details>
    </article>
  );
}
