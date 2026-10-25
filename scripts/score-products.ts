// Scores every product for outreach priority (products.priority_score / priority_reasons) and prints a
// calibration report: score distribution, per-source averages, and the top, a random sample and the bottom.
// Safe to re-run; only changed rows are written.
//
//   npx tsx --env-file=.env.local scripts/score-products.ts            # score all, print the report
//   npx tsx --env-file=.env.local scripts/score-products.ts --only-changed
//   npx tsx --env-file=.env.local scripts/score-products.ts --dry-run --no-report --limit 500
import type postgres from "postgres";
import { sql } from "@/lib/db";
import { scoreProducts } from "@/scoring";

function flag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

type Listed = { score: number; key: string; sources: string[]; reasons: string[] };

function printList(title: string, rows: Listed[]) {
  console.log(`\n## ${title}`);
  for (const r of rows) {
    console.log(`${r.score.toFixed(1).padStart(5)}  ${r.key.padEnd(34).slice(0, 34)} ${r.sources.join(",").padEnd(22).slice(0, 22)} ${r.reasons.join(" · ")}`);
  }
}

async function report(sample: number) {
  const distribution = await sql<{ bucket: string; products: number }[]>`
    select (floor(priority_score / 10) * 10)::int || '–' || (floor(priority_score / 10) * 10 + 9)::int as bucket,
      count(*)::int as products
    from products where priority_score is not null
    group by floor(priority_score / 10) order by floor(priority_score / 10) desc
  `;
  console.log("\n## Distribution");
  for (const d of distribution) console.log(`${d.bucket.padStart(6)}  ${String(d.products).padStart(6)}`);

  const [summary] = await sql<{ products: number; unscored: number; no_reasons: number; p50: number; p90: number; p99: number }[]>`
    select count(*)::int as products,
      count(*) filter (where priority_score is null)::int as unscored,
      count(*) filter (where cardinality(priority_reasons) = 0)::int as no_reasons,
      percentile_cont(0.5) within group (order by priority_score) as p50,
      percentile_cont(0.9) within group (order by priority_score) as p90,
      percentile_cont(0.99) within group (order by priority_score) as p99
    from products
  `;
  console.log(
    `products ${summary.products}, unscored ${summary.unscored}, without reasons ${summary.no_reasons}, ` +
      `p50 ${summary.p50?.toFixed(1)}, p90 ${summary.p90?.toFixed(1)}, p99 ${summary.p99?.toFixed(1)}`,
  );

  const bySource = await sql<{ source: string; products: number; avg: number; top: number }[]>`
    select l.source, count(distinct p.id)::int as products, avg(p.priority_score)::real as avg,
      count(distinct p.id) filter (where p.priority_score >= 60)::int as top
    from products p join launches l on l.product_id = p.id
    group by l.source order by avg desc
  `;
  console.log("\n## Per source (a product counts under each source it launched on)");
  console.log("source        products   avg   ≥60");
  for (const s of bySource) {
    console.log(`${s.source.padEnd(12)} ${String(s.products).padStart(9)} ${s.avg.toFixed(1).padStart(5)} ${String(s.top).padStart(5)}`);
  }

  const listed = (order: postgres.PendingQuery<postgres.Row[]>) => sql<Listed[]>`
    select p.priority_score as score, p.key, p.priority_reasons as reasons,
      coalesce((select array_agg(distinct l.source) from launches l where l.product_id = p.id), '{}') as sources
    from products p where p.priority_score is not null
    ${order}
    limit ${sample}
  `;
  printList(`Top ${sample}`, await listed(sql`order by p.priority_score desc, p.id`));
  printList(`Random ${sample}`, await listed(sql`order by random()`));
  printList(`Bottom ${sample}`, await listed(sql`order by p.priority_score asc, p.id`));
}

async function main() {
  const limit = option("limit");
  await scoreProducts({
    limit: limit ? Number(limit) : undefined,
    onlyChanged: flag("only-changed"),
    dryRun: flag("dry-run"),
    log: console.log,
  });
  if (!flag("no-report")) await report(Number(option("sample") ?? 50));
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
