import Link from "next/link";
import { Suspense } from "react";
import { getOutreachCounts } from "@/mail/queries";
import { primaryButton } from "./styles";

const tab = (active: boolean) =>
  `-mb-px border-b-2 px-3 py-2 ${
    active
      ? "border-zinc-900 font-medium text-zinc-900 dark:border-zinc-100 dark:text-zinc-100"
      : "border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
  }`;

/** Posta's sections: the mail client and the outreach queue. */
export function MailTabs({ active }: { active: "inbox" | "outreach" | "compose" }) {
  return (
    <nav className="mb-4 flex flex-wrap items-center gap-x-1 border-b border-zinc-200 text-sm dark:border-zinc-800">
      <Link href="/mail" className={tab(active === "inbox")}>
        Gelen kutusu
      </Link>
      <Link href="/mail/outreach" className={tab(active === "outreach")}>
        Outreach
        <Suspense fallback={null}>
          <OutreachBadge />
        </Suspense>
      </Link>
      <span className="ml-auto flex items-center gap-3 pb-1.5">
        {active !== "compose" && (
          <Link href="/mail/compose" className={primaryButton}>
            Yeni e-posta
          </Link>
        )}
        <Link href="/settings/mailboxes" className="text-zinc-500 hover:underline">
          Posta kutuları
        </Link>
      </span>
    </nav>
  );
}

async function OutreachBadge() {
  const { drafts, unhandled } = await getOutreachCounts();
  if (!drafts && !unhandled) return null;
  return (
    <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
      {[drafts && `${drafts} taslak`, unhandled && `${unhandled} yanıt`].filter(Boolean).join(" · ")}
    </span>
  );
}
