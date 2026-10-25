// One-off cleanup: removes products that have no site of their own (GitHub repos, *.vercel.app demos,
// YouTube videos...), gives the ones that declare a homepage their real site, and prints what changed.
// Safe to re-run. linkLaunches() prunes on every run anyway; this script adds the rescue pass and the report.
//
//   npx tsx --env-file=.env.local scripts/prune-junk.ts
//
// Set GITHUB_TOKEN to look up GitHub repo homepages at 5000 an hour instead of 60.
import { rescueHomepages } from "@/collectors/homepage";
import { collectShowHN } from "@/collectors/showhn";
import { sql } from "@/lib/db";
import { linkLaunches } from "@/lib/store";
import { skipReason } from "@/lib/urls";

type Tally = Record<string, Record<string, number>>;

function add(tally: Tally, row: string, column: string, n = 1) {
  tally[row] ??= {};
  tally[row][column] = (tally[row][column] ?? 0) + n;
}

async function productsBySource(): Promise<Record<string, number>> {
  const rows = await sql<{ source: string; products: number }[]>`
    select source, count(distinct product_id)::int as products
    from launches where product_id is not null
    group by source order by source
  `;
  return Object.fromEntries(rows.map((r) => [r.source, r.products]));
}

async function main() {
  const before = await productsBySource();
  const [{ total: totalBefore }] = await sql<{ total: number }[]>`select count(*)::int as total from products`;

  // What the current rules remove: products whose every launch is skipped, by reason and by source.
  const linked = await sql<{ product_id: string; source: string; website: string }[]>`
    select product_id, source, website from launches where product_id is not null
  `;
  const products = new Map<string, { sources: Set<string>; reasons: (string | null)[] }>();
  for (const launch of linked) {
    const product = products.get(launch.product_id) ?? { sources: new Set(), reasons: [] };
    product.sources.add(launch.source);
    product.reasons.push(skipReason(launch.website));
    products.set(launch.product_id, product);
  }
  const removing: Tally = {};
  for (const { sources, reasons } of products.values()) {
    if (reasons.some((r) => r === null)) continue;
    for (const source of sources) add(removing, reasons[0]!, source);
    add(removing, reasons[0]!, "products");
  }

  console.log("link (prune)", await linkLaunches());

  // Show HN posts keep their text since this change; re-read the ones we have so the rescue can use it.
  const [{ days }] = await sql<{ days: number }[]>`
    select ceil(extract(epoch from now() - min(launched_at)) / 86400)::int + 1 as days
    from launches where source = 'showhn'
  `;
  console.log("showhn (+ rescue)", await collectShowHN(days ?? 90));
  console.log("rescue (all sources)", await rescueHomepages());
  console.log("link", await linkLaunches());
  // Products an earlier rescue left without launches. The age check keeps clear of a worker that has just
  // inserted a product and is about to link it.
  const orphans = await sql`
    delete from products p
    where not exists (select 1 from launches l where l.product_id = p.id)
      and p.status = 'new' and p.notes is null and p.created_at < now() - interval '1 minute'
    returning p.id
  `;
  console.log("orphan products deleted", orphans.length);

  const after = await productsBySource();
  const [{ total: totalAfter }] = await sql<{ total: number }[]>`select count(*)::int as total from products`;
  const skipped = await sql<{ skip_reason: string; source: string; launches: number }[]>`
    select skip_reason, source, count(*)::int as launches
    from launches where skip_reason is not null
    group by 1, 2
  `;
  const skippedTally: Tally = {};
  for (const r of skipped) add(skippedTally, r.skip_reason, r.source, r.launches);

  const rescued = await sql<{ source: string; launches: number; products: number; shared: number }[]>`
    select l.source, count(*)::int as launches, count(distinct l.product_id)::int as products,
      count(distinct l.product_id) filter (
        where exists (select 1 from launches o where o.product_id = l.product_id and o.original_website is null)
      )::int as shared
    from launches l
    where l.original_website is not null
    group by l.source order by l.source
  `;
  const left = (await sql<{ website: string }[]>`select website from products`).filter((p) =>
    skipReason(p.website),
  ).length;

  console.log("\nProducts removed by this run's rules (before linking), by reason and source:");
  console.table(removing);
  console.log("Skipped launches now in the table, by reason and source:");
  console.table(skippedTally);
  console.log("Rescued launches (website replaced by the product's own site):");
  console.table(rescued);
  console.log("Products per source, before → after:");
  console.table(
    Object.fromEntries(
      [...new Set([...Object.keys(before), ...Object.keys(after)])].map((s) => [
        s,
        { before: before[s] ?? 0, after: after[s] ?? 0 },
      ]),
    ),
  );
  console.log({ productsBefore: totalBefore, productsAfter: totalAfter, junkProductsLeft: left });
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
