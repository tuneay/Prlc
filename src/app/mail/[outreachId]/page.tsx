import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MailComposer } from "@/components/mail/mail-composer";
import { MessageThread } from "@/components/mail/message-thread";
import { sectionTitle } from "@/components/mail/styles";
import { OUTREACH_STATUSES } from "@/lib/campaigns";
import { getOutreachHead } from "@/mail/queries";

export const metadata: Metadata = { title: "E-posta · PrLc" };

/** One startup in one campaign: write the next email and read the whole thread. */
export default function OutreachMailPage({ params }: PageProps<"/mail/[outreachId]">) {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-5">
      <Link href="/mail/outreach" className="text-sm text-zinc-500 hover:underline">
        ← Outreach
      </Link>
      <Suspense fallback={<p className="py-10 text-sm text-zinc-400">Yükleniyor…</p>}>
        <OutreachMail params={params} />
      </Suspense>
    </main>
  );
}

async function OutreachMail({ params }: Pick<PageProps<"/mail/[outreachId]">, "params">) {
  const id = Number((await params).outreachId);
  const head = Number.isInteger(id) ? await getOutreachHead(id) : null;
  if (!head) notFound();

  return (
    <div className="mt-3 space-y-6">
      <header>
        <h1 className="text-xl font-semibold tracking-tight">
          <Link href={`/products/${head.product_id}`} className="hover:underline">
            {head.product}
          </Link>
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          {head.campaign} · {OUTREACH_STATUSES[head.status]} ·{" "}
          <a href={head.website} target="_blank" rel="noreferrer" className="hover:underline">
            {head.website}
          </a>
        </p>
        {head.notes && <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">Not: {head.notes}</p>}
      </header>
      <section>
        <h2 className={sectionTitle}>Sıradaki e-posta</h2>
        <MailComposer outreachId={head.id} />
      </section>
      <section>
        <h2 className={sectionTitle}>Yazışma</h2>
        <MessageThread outreachId={head.id} />
      </section>
    </div>
  );
}
