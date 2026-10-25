import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { updateProduct } from "@/app/actions";
import { SourceBadge } from "@/components/badges";
import { ProductLogo } from "@/components/product-logo";
import { formatDate, formatDateTime, summaryOf } from "@/lib/format";
import { getProduct, STATUSES } from "@/lib/queries";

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

  const save = updateProduct.bind(null, product.id);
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
        </div>
      </header>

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

      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-500">Takip</h2>
        <form action={save} className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {Object.entries(STATUSES).map(([value, label]) => (
              <label
                key={value}
                className="flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1.5 text-sm has-checked:border-zinc-900 has-checked:bg-zinc-900 has-checked:text-white dark:border-zinc-700 dark:has-checked:border-zinc-100 dark:has-checked:bg-zinc-100 dark:has-checked:text-zinc-900"
              >
                <input type="radio" name="status" value={value} defaultChecked={product.status === value} className="sr-only" />
                {label}
              </label>
            ))}
          </div>
          <textarea
            name="notes"
            defaultValue={product.notes ?? ""}
            rows={4}
            placeholder="Ürünü denediğinde fark ettiğin somut bir detay, kiminle konuştuğun…"
            className="w-full rounded-md border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
          />
          <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Kaydet
          </button>
        </form>
      </section>
    </article>
  );
}
