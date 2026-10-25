import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { SocialChips, SourceBadge, StatusLabel } from "@/components/badges";
import { ProductLogo } from "@/components/product-logo";
import { formatDate, formatNumber, summaryOf } from "@/lib/format";
import { listProducts, PAGE_SIZE, parseFilters, SOURCES, STATUSES, type Filters } from "@/lib/queries";

export default function Home({ searchParams }: PageProps<"/">) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
      <Suspense fallback={<p className="py-10 text-center text-sm text-zinc-400">Yükleniyor…</p>}>
        <ProductList searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function toQuery(f: Filters, page?: number) {
  const params = new URLSearchParams();
  for (const key of ["q", "source", "contact", "status", "days"] as const) {
    if (f[key]) params.set(key, f[key]);
  }
  if (page && page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `?${query}` : "";
}

const selectClass =
  "rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950";

async function ProductList({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const filters = parseFilters(await searchParams);
  const { rows, total } = await listProducts(filters);
  const page = filters.page ?? 1;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <>
      <Form action="/" className="mb-4 flex flex-wrap items-center gap-2">
        <input
          name="q"
          defaultValue={filters.q}
          placeholder="Ad, açıklama veya alan adı ara"
          className="w-64 rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 text-sm dark:border-zinc-700"
        />
        <AutoSubmitSelect name="source" defaultValue={filters.source ?? ""} className={selectClass}>
          <option value="">Tüm kaynaklar</option>
          {Object.entries(SOURCES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </AutoSubmitSelect>
        <AutoSubmitSelect name="contact" defaultValue={filters.contact ?? ""} className={selectClass}>
          <option value="">Tüm iletişim durumları</option>
          <option value="email">E-postası olanlar</option>
          <option value="any">Herhangi bir iletişimi olanlar</option>
          <option value="none">Tarandı, bulunamadı</option>
          <option value="unchecked">Henüz taranmadı</option>
        </AutoSubmitSelect>
        <AutoSubmitSelect name="days" defaultValue={filters.days ?? ""} className={selectClass}>
          <option value="">Her zaman</option>
          <option value="7">Son 7 gün</option>
          <option value="30">Son 30 gün</option>
          <option value="90">Son 90 gün</option>
          <option value="365">Son 1 yıl</option>
        </AutoSubmitSelect>
        <AutoSubmitSelect name="status" defaultValue={filters.status ?? ""} className={selectClass}>
          <option value="">Tüm durumlar</option>
          {Object.entries(STATUSES).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </AutoSubmitSelect>
        <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
          Ara
        </button>
        <Link href="/" className="text-sm text-zinc-500 hover:underline">
          Temizle
        </Link>
        <span className="ml-auto flex items-center gap-3 text-sm text-zinc-500">
          {formatNumber(total)} sonuç
          <a href={`/export${toQuery(filters)}`} className="font-medium text-zinc-900 hover:underline dark:text-zinc-100">
            CSV indir
          </a>
        </span>
      </Form>

      <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
            <tr>
              <th className="w-0 py-2 pl-3">
                <span className="sr-only">Logo</span>
              </th>
              <th className="px-3 py-2 font-medium">Ürün</th>
              <th className="px-3 py-2 font-medium">Kaynak</th>
              <th className="px-3 py-2 font-medium whitespace-nowrap">Lansman</th>
              <th className="px-3 py-2 font-medium">İletişim</th>
              <th className="px-3 py-2 font-medium">Durum</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.map((p) => (
              <tr key={p.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/60">
                <td className="py-2.5 pl-3">
                  <Link href={`/products/${p.id}`} tabIndex={-1} aria-hidden className="block">
                    <ProductLogo name={p.name} logoUrl={p.logo_url} website={p.website} siteKey={p.key} />
                  </Link>
                </td>
                <td className="max-w-md px-3 py-2.5">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <Link href={`/products/${p.id}`} className="truncate font-medium hover:underline">
                      {p.name}
                    </Link>
                    <a
                      href={p.website}
                      target="_blank"
                      rel="noreferrer"
                      className="min-w-0 shrink truncate text-[11px] text-zinc-400 hover:underline dark:text-zinc-500"
                    >
                      {p.key}
                    </a>
                  </div>
                  <p title={summaryOf(p) ?? undefined} className="line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {summaryOf(p) ?? <span className="text-zinc-300 dark:text-zinc-600">Açıklama yok</span>}
                  </p>
                </td>
                <td className="px-3 py-2.5">
                  <span className="flex items-center gap-2.5">
                    <span className="flex flex-col gap-1">
                      {p.sources?.map((s) => <SourceBadge key={s} source={s} />)}
                    </span>
                    {p.score != null && (
                      <span title="En yüksek oy / puan" className="text-[11px] whitespace-nowrap text-zinc-400 tabular-nums">
                        {p.score}↑
                      </span>
                    )}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-xs whitespace-nowrap text-zinc-500">{formatDate(p.launched_at)}</td>
                <td className="px-3 py-2.5 text-xs">
                  {p.email ? (
                    <a href={`mailto:${p.email}`} className="font-mono text-zinc-800 hover:underline dark:text-zinc-200">
                      {p.email}
                    </a>
                  ) : (
                    <span className="text-zinc-400">{p.contacts_checked_at ? "e-posta yok" : "taranmadı"}</span>
                  )}
                  {p.email_count > 1 && <span className="ml-1 text-zinc-400">+{p.email_count - 1}</span>}
                  {p.socials.length > 0 && (
                    <div className="mt-1">
                      <SocialChips kinds={p.socials} />
                    </div>
                  )}
                </td>
                <td className="px-3 py-2.5 whitespace-nowrap">
                  <StatusLabel status={p.status} />
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-10 text-center text-zinc-400">
                  Bu filtrelerle ürün yok.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {pages > 1 && (
        <nav className="mt-4 flex items-center justify-center gap-4 text-sm">
          {page > 1 ? (
            <Link href={`/${toQuery(filters, page - 1)}`} className="hover:underline">
              ← Önceki
            </Link>
          ) : (
            <span className="text-zinc-300 dark:text-zinc-700">← Önceki</span>
          )}
          <span className="text-zinc-500">
            {page} / {formatNumber(pages)}
          </span>
          {page < pages ? (
            <Link href={`/${toQuery(filters, page + 1)}`} className="hover:underline">
              Sonraki →
            </Link>
          ) : (
            <span className="text-zinc-300 dark:text-zinc-700">Sonraki →</span>
          )}
        </nav>
      )}
    </>
  );
}
