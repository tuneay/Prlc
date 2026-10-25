import Link from "next/link";
import { Suspense } from "react";
import { placeholderValues } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/format";
import { hasSecretKey } from "@/mail/crypto";
import { getComposerData } from "@/mail/queries";
import { ComposerForm } from "./composer-form";

/**
 * Writes and sends the next email of one outreach row (first email or follow-up). Loads its own data inside
 * a Suspense boundary, so it can be dropped into any page.
 */
export function MailComposer({ outreachId }: { outreachId: number }) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-400">E-posta hazırlanıyor…</p>}>
      <Composer outreachId={outreachId} />
    </Suspense>
  );
}

async function Composer({ outreachId }: { outreachId: number }) {
  const data = await getComposerData(outreachId);
  if (!data) return <p className="text-sm text-zinc-500">Bu kayıt bulunamadı.</p>;
  if (!hasSecretKey()) {
    return (
      <p className="text-sm text-red-700 dark:text-red-300">
        PRLC_SECRET_KEY tanımlı değil; posta kutusu şifreleri çözülemez. README&apos;deki adımlara bak.
      </p>
    );
  }
  if (data.mailboxes.length === 0) {
    return (
      <p className="text-sm text-zinc-500">
        Göndermek için önce bir posta kutusu bağla:{" "}
        <Link href="/settings/mailboxes" className="font-medium text-zinc-900 underline dark:text-zinc-100">
          Posta kutuları
        </Link>
      </p>
    );
  }
  if (data.step === null) {
    return <p className="text-sm text-zinc-500">Üç e-postanın hepsi gönderildi; bu kişiye başka e-posta gitmez.</p>;
  }

  const defaultTo = data.draft?.to_email || data.outreach.email || "";
  const values = placeholderValues({
    first_name: data.outreach.first_name,
    contact_email: defaultTo,
    product: data.outreach.product,
    notes: data.outreach.notes,
    sender_name: data.outreach.sender_name,
    campaign: data.outreach.campaign,
  });
  const form = (
    <ComposerForm
      key={`${outreachId}-${data.step}`}
      outreachId={outreachId}
      step={data.step}
      values={values}
      campaignSender={data.outreach.sender_name}
      firstSubject={data.firstSubject}
      defaultTo={defaultTo}
      defaultMailboxId={data.lastMailboxId}
      blockers={data.blockers}
      draft={data.draft}
      templates={data.templates}
      mailboxes={data.mailboxes}
    />
  );

  if (data.blockers.length === 0 || data.draft) return form;
  // A reply, a suppression or the like: nothing more to write. Only the follow-up date: offer to write it early.
  if (data.hardBlockers.length > 0) {
    return (
      <ul className="space-y-0.5 text-sm text-zinc-600 dark:text-zinc-400">
        {data.hardBlockers.map((b) => (
          <li key={b}>• {b}</li>
        ))}
      </ul>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Son e-posta {formatDateTime(data.lastSentAt)} tarihinde gitti. Yanıt gelmezse takip {formatDateTime(data.followUpAt)}{" "}
        sonrasında taslak olarak hazırlanır ve onayını bekler.
      </p>
      <details>
        <summary className="cursor-pointer text-sm text-zinc-500">Takibi şimdiden yaz</summary>
        <div className="mt-3">{form}</div>
      </details>
    </div>
  );
}
