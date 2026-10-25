import Link from "next/link";
import { Suspense } from "react";
import { createCampaign, selectCampaign, setCampaignArchived } from "@/app/actions";
import { CampaignFields } from "@/components/campaign-fields";
import { OUTREACH_STATUSES } from "@/lib/campaigns";
import { formatNumber } from "@/lib/format";
import { campaignCounts, getCurrentCampaign, listCampaigns } from "@/lib/queries";

export default function CampaignsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-5">
      <h1 className="text-xl font-semibold tracking-tight">Kampanyalar</h1>
      <Suspense fallback={<p className="text-sm text-zinc-400">Yükleniyor…</p>}>
        <CampaignList />
      </Suspense>
      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-500">Yeni kampanya</h2>
        <form action={createCampaign} className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
          <CampaignFields />
          <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Oluştur
          </button>
        </form>
      </section>
    </main>
  );
}

async function CampaignList() {
  const [campaigns, counts, current] = await Promise.all([
    listCampaigns({ archived: true }),
    campaignCounts(),
    getCurrentCampaign(),
  ]);
  if (campaigns.length === 0) return <p className="text-sm text-zinc-500">Henüz kampanya yok.</p>;

  return (
    <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
      {campaigns.map((c) => {
        const n = counts.get(c.id);
        const archived = c.archived_at != null;
        return (
          <li key={c.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 ${archived ? "opacity-60" : ""}`}>
            <div className="min-w-0">
              <p className="flex items-baseline gap-2">
                <Link href={`/campaigns/${c.id}`} className="font-medium hover:underline">
                  {c.name}
                </Link>
                {current?.id === c.id && <span className="text-xs text-emerald-700 dark:text-emerald-300">seçili</span>}
                {archived && <span className="text-xs text-zinc-400">arşivde</span>}
                {c.website && (
                  <a href={c.website} target="_blank" rel="noreferrer" className="text-xs text-zinc-400 hover:underline">
                    {c.website.replace(/^https?:\/\//, "")}
                  </a>
                )}
              </p>
              <p className="text-xs text-zinc-500">
                {formatNumber(n?.total ?? 0)} girişim
                {(Object.keys(OUTREACH_STATUSES) as (keyof typeof OUTREACH_STATUSES)[]).map((s) =>
                  n?.[s] ? (
                    <span key={s}>
                      {" "}
                      · {formatNumber(n[s])} {OUTREACH_STATUSES[s].toLocaleLowerCase("tr")}
                    </span>
                  ) : null,
                )}
              </p>
            </div>
            <div className="ml-auto flex items-center gap-3 text-sm">
              {!archived && current?.id !== c.id && (
                <form action={selectCampaign.bind(null, c.id)}>
                  <button className="text-zinc-600 hover:underline dark:text-zinc-300">Seç</button>
                </form>
              )}
              <form action={setCampaignArchived.bind(null, c.id, !archived)}>
                <button className="text-zinc-500 hover:underline">{archived ? "Arşivden çıkar" : "Arşivle"}</button>
              </form>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
