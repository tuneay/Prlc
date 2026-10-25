import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { removeFromCampaign, saveOutreach, selectCampaign } from "@/app/actions";
import { PriorityTags, SourceBadge, StatusLabel } from "@/components/badges";
import { MailComposer } from "@/components/mail/mail-composer";
import { MessageThread } from "@/components/mail/message-thread";
import { ProductLogo } from "@/components/product-logo";
import { firstNameFromEmail, OUTREACH_STATUSES } from "@/lib/campaigns";
import { formatDate, formatDateTime, summaryOf, toDateInput } from "@/lib/format";
import {
  getCurrentCampaign,
  getProduct,
  getProductOutreach,
  getSuppressions,
  type Campaign,
  type ProductOutreach,
} from "@/lib/queries";

const KIND_LABELS: Record<string, string> = {
  email: "E-posta",
  website: "Asıl site",
  x: "X",
  linkedin: "LinkedIn",
  github: "GitHub",
  instagram: "Instagram",
  youtube: "YouTube",
  discord: "Discord",
};

const normalize = (text: string) => text.trim().toLowerCase().replace(/[.!]+$/, "");

const SUPPRESSION_REASONS: Record<string, string> = {
  unsubscribed: "listeden çıktı",
  replied_no: "istemediğini söyledi",
  bounced: "geri döndü",
  manual: "elle engellendi",
};

const inputClass = "rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 text-sm dark:border-zinc-700";
const chipClass =
  "flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-sm has-checked:border-zinc-900 has-checked:bg-zinc-900 has-checked:text-white dark:border-zinc-700 dark:has-checked:border-zinc-100 dark:has-checked:bg-zinc-100 dark:has-checked:text-zinc-900";

export default function ProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-5">
      <Link href="/" className="text-sm text-zinc-500 hover:underline">
        ← Liste
      </Link>
      <Suspense fallback={<p className="py-10 text-sm text-zinc-400">Yükleniyor…</p>}>
        <ProductDetail params={params} />
      </Suspense>
    </main>
  );
}

async function ProductDetail({ params }: Pick<PageProps<"/products/[id]">, "params">) {
  const id = Number((await params).id);
  const product = Number.isInteger(id) ? await getProduct(id) : null;
  if (!product) notFound();

  const [campaign, outreach] = await Promise.all([getCurrentCampaign(), getProductOutreach(product.id)]);
  const current = campaign ? (outreach.find((o) => o.campaign_id === campaign.id) ?? null) : null;
  const others = outreach.filter((o) => o !== current);
  const emails = product.contacts.filter((c) => c.kind === "email").map((c) => c.value);
  const suppressed = await getSuppressions([...emails, ...(current?.contact_email ? [current.contact_email] : [])]);
  const summary = summaryOf(product);
  // The site's own description, when it says something the launch tagline doesn't.
  const siteDescription =
    product.tagline && product.description && normalize(product.description) !== normalize(product.tagline)
      ? product.description.trim()
      : null;
  const sources = [...new Set(product.launches.map((l) => l.source))];

  return (
    <article className="mt-3 space-y-6">
      <header className="flex items-start gap-4">
        <ProductLogo
          name={product.name}
          logoUrl={product.logo_url}
          website={product.website}
          siteKey={product.key}
          size={56}
        />
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{product.name}</h1>
          {summary && <p className="mt-1 text-zinc-600 dark:text-zinc-400">{summary}</p>}
          {siteDescription && (
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              <span className="text-zinc-400 dark:text-zinc-500">Kendi sitesinde: </span>
              {siteDescription}
            </p>
          )}
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
            <a href={product.website} target="_blank" rel="noreferrer" className="font-medium hover:underline">
              {product.website}
            </a>
            <span className="text-zinc-400">İlk lansman {formatDate(product.launched_at)}</span>
            {sources.map((s) => (
              <SourceBadge key={s} source={s} />
            ))}
          </p>
          {(product.priority_score != null || product.priority_reasons.length > 0) && (
            <div className="mt-2">
              <PriorityTags score={product.priority_score} reasons={product.priority_reasons} max={8} />
            </div>
          )}
        </div>
      </header>

      {campaign ? (
        <OutreachSection
          campaign={campaign}
          productId={product.id}
          outreach={current}
          emails={emails}
          defaultEmail={product.default_email}
          suppressed={suppressed}
        />
      ) : (
        <p className="text-sm text-zinc-500">
          Takip için önce bir <Link href="/campaigns" className="underline">kampanya</Link> oluştur.
        </p>
      )}

      {/* Mail for this product's outreach row in the campaign picked in the header; shown once that row exists. */}
      {current && (
        <section id="mail" className="space-y-4">
          <h2 className="text-sm font-semibold text-zinc-500">E-posta</h2>
          <MailComposer outreachId={current.id} />
          <MessageThread outreachId={current.id} />
        </section>
      )}

      {others.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-zinc-500">Diğer kampanyalarda</h2>
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {others.map((o) => (
              <OtherCampaign key={o.id} outreach={o} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-500">İletişim</h2>
        {product.contacts.length > 0 ? (
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
            {product.contacts.map((c) => (
              <li key={c.id} className="flex flex-wrap items-baseline gap-x-3 px-3 py-2">
                <span className="w-20 shrink-0 text-xs text-zinc-500">{KIND_LABELS[c.kind] ?? c.kind}</span>
                <a
                  href={c.kind === "email" ? `mailto:${c.value}` : c.value}
                  target={c.kind === "email" ? undefined : "_blank"}
                  rel="noreferrer"
                  className="font-mono text-[13px] hover:underline"
                >
                  {c.value}
                </a>
                {c.found_on && (
                  <a
                    href={c.found_on}
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto truncate text-xs text-zinc-400 hover:underline"
                  >
                    bulunduğu yer: {new URL(c.found_on).hostname + new URL(c.found_on).pathname}
                  </a>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-500">
            {product.contacts_checked_at
              ? `Herkese açık bir iletişim bilgisi bulunamadı${product.contacts_error ? ` (${product.contacts_error})` : ""}.`
              : "Bu ürün henüz taranmadı. `npm run prlc -- enrich` çalıştırınca taranır."}
          </p>
        )}
        {product.contacts_checked_at && (
          <p className="mt-1 text-xs text-zinc-400">Son tarama {formatDateTime(product.contacts_checked_at)}</p>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-500">Lansmanlar</h2>
        <ul className="space-y-2">
          {product.launches.map((l) => (
            <li key={l.id} className="rounded-lg border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
              <div className="flex flex-wrap items-center gap-2">
                <SourceBadge source={l.source} />
                {l.url ? (
                  <a href={l.url} target="_blank" rel="noreferrer" className="font-medium hover:underline">
                    {l.name}
                  </a>
                ) : (
                  <span className="font-medium">{l.name}</span>
                )}
                <span className="text-xs text-zinc-400">{formatDate(l.launched_at)}</span>
                {l.score != null && <span className="text-xs text-zinc-400">{l.score} puan</span>}
              </div>
              {l.tagline && <p className="mt-1 text-zinc-600 dark:text-zinc-400">{l.tagline}</p>}
              <p className="mt-1 text-xs text-zinc-400">
                {l.author && <>Paylaşan: {l.author}</>}
                {l.categories.length > 0 && <> · {l.categories.slice(0, 6).join(", ")}</>}
              </p>
            </li>
          ))}
        </ul>
      </section>

    </article>
  );
}

function OutreachSection({
  campaign,
  productId,
  outreach,
  emails,
  defaultEmail,
  suppressed,
}: {
  campaign: Campaign;
  productId: number;
  outreach: ProductOutreach | null;
  emails: string[];
  defaultEmail: string | null;
  suppressed: Map<string, string>;
}) {
  const save = saveOutreach.bind(null, campaign.id, productId);
  const chosen = outreach ? outreach.contact_email : defaultEmail;
  const custom = chosen && !emails.includes(chosen) ? chosen : null;
  const chosenBlock = chosen ? suppressed.get(chosen.toLowerCase()) : undefined;

  return (
    <section className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">
          <span className="font-normal text-zinc-500">Kampanya:</span> {campaign.name}
        </h2>
        {outreach ? (
          <span className="text-xs text-zinc-400">
            {outreach.last_contacted_at && <>Son temas {formatDateTime(outreach.last_contacted_at)} · </>}
            {outreach.replied_at && <>Yanıt {formatDateTime(outreach.replied_at)} · </>}
            Güncellendi {formatDateTime(outreach.updated_at)}
          </span>
        ) : (
          <span className="text-xs text-zinc-400">Henüz bu kampanyada değil; kaydedince eklenir.</span>
        )}
      </div>

      {chosenBlock && (
        <p className="mb-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-800 dark:bg-red-950/50 dark:text-red-300">
          {chosen} engelli ({SUPPRESSION_REASONS[chosenBlock] ?? chosenBlock}). Bu adrese tekrar yazılmamalı.
        </p>
      )}

      {/* Remounts when the campaign or the saved row changes; inputs keep their old state otherwise. */}
      <form
        key={`${campaign.id}:${productId}:${outreach?.updated_at.getTime() ?? "none"}`}
        action={save}
        className="space-y-4"
      >
        <div className="flex flex-wrap gap-2">
          {Object.entries(OUTREACH_STATUSES).map(([value, label]) => (
            <label key={value} className={chipClass}>
              <input
                type="radio"
                name="status"
                value={value}
                defaultChecked={(outreach?.status ?? "new") === value}
                className="sr-only"
              />
              {label}
            </label>
          ))}
        </div>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-zinc-500">Hangi adrese yazılacak</legend>
          <div className="space-y-1.5 text-sm">
            {emails.map((email) => {
              const block = suppressed.get(email.toLowerCase());
              return (
                <label key={email} className="flex items-center gap-2">
                  <input type="radio" name="contact_email" value={email} defaultChecked={chosen === email} />
                  <span className="font-mono text-[13px]">{email}</span>
                  {email === defaultEmail && <span className="text-xs text-zinc-400">varsayılan</span>}
                  {block && (
                    <span className="text-xs text-red-700 dark:text-red-300">
                      engelli: {SUPPRESSION_REASONS[block] ?? block}
                    </span>
                  )}
                </label>
              );
            })}
            <label className="flex items-center gap-2">
              <input type="radio" name="contact_email" value="custom" defaultChecked={custom != null} />
              <span className="text-zinc-500">Başka:</span>
              <input
                type="email"
                name="custom_email"
                defaultValue={custom ?? ""}
                placeholder="kurucu@ornek.com"
                className={`${inputClass} w-64 font-mono text-[13px]`}
              />
            </label>
            {emails.length > 0 && (
              <label className="flex items-center gap-2">
                <input type="radio" name="contact_email" value="" defaultChecked={!chosen} />
                <span className="text-zinc-500">Henüz seçme</span>
              </label>
            )}
          </div>
        </fieldset>

        <div className="flex flex-wrap gap-4">
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-500">
            Kurucunun adı
            <input
              name="first_name"
              defaultValue={outreach?.first_name ?? ""}
              placeholder={firstNameFromEmail(chosen) ?? "bilinmiyor (there)"}
              className={`${inputClass} w-48 font-normal text-zinc-900 dark:text-zinc-100`}
            />
          </label>
          <label className="flex flex-col gap-1 text-xs font-medium text-zinc-500">
            Sonraki adım
            <input
              type="date"
              name="next_step_at"
              defaultValue={toDateInput(outreach?.next_step_at ?? null)}
              className={`${inputClass} font-normal text-zinc-900 dark:text-zinc-100`}
            />
          </label>
        </div>

        <label className="block text-xs font-medium text-zinc-500">
          Ürüne dair gözlemin <span className="font-mono font-normal">{"{{note}}"}</span>
          <textarea
            name="notes"
            defaultValue={outreach?.notes ?? ""}
            rows={4}
            placeholder="Ürünü denediğinde fark ettiğin somut bir detay. Şablonlarda {{note}} yerine geçer."
            className={`${inputClass} mt-1 block w-full px-3 py-2 font-normal text-zinc-900 dark:text-zinc-100`}
          />
        </label>

        <div className="flex items-center gap-3">
          <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Kaydet
          </button>
          {outreach && outreach.messages === 0 && (
            <button
              formAction={removeFromCampaign.bind(null, campaign.id, productId)}
              className="text-sm text-zinc-500 hover:text-red-700 hover:underline"
            >
              Kampanyadan çıkar
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

function OtherCampaign({ outreach: o }: { outreach: ProductOutreach }) {
  return (
    <li className="px-3 py-2">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Link href={`/campaigns/${o.campaign_id}`} className="font-medium hover:underline">
          {o.campaign}
        </Link>
        {o.campaign_archived && <span className="text-xs text-zinc-400">arşivde</span>}
        <StatusLabel status={o.status} />
        {o.contact_email && <span className="font-mono text-xs text-zinc-500">{o.contact_email}</span>}
        <span className="text-xs text-zinc-400">
          {o.last_contacted_at ? `Son temas ${formatDate(o.last_contacted_at)}` : `Eklendi ${formatDate(o.updated_at)}`}
        </span>
        {!o.campaign_archived && (
          <form action={selectCampaign.bind(null, o.campaign_id)} className="ml-auto">
            <button className="text-xs text-zinc-500 hover:underline">Bu kampanyaya geç</button>
          </form>
        )}
      </div>
      {o.notes && <p className="mt-1 line-clamp-2 text-xs text-zinc-500">{o.notes}</p>}
    </li>
  );
}
