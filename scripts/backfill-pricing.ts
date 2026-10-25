// One-off: reads the home page of products crawled before pricing pages were recorded and fills
// products.has_pricing, which the priority score counts. One request per product; resumable and safe to re-run.
// Rescores afterwards so the new signal shows up at once.
//
//   npx tsx --env-file=.env.local scripts/backfill-pricing.ts [--limit 5000]
import { sitePricing } from "@/enrich/contacts";
import { sql } from "@/lib/db";
import { mapLimit } from "@/lib/http";
import { scoreProducts } from "@/scoring";

async function main() {
  const i = process.argv.indexOf("--limit");
  const limit = i >= 0 ? Number(process.argv[i + 1]) : 5000;
  const products = await sql<{ id: string; website: string }[]>`
    select id, website from products
    where contacts_checked_at is not null and contacts_error is null and has_pricing is null
      and key not like '%/%'
    order by priority_score desc nulls last
    limit ${limit}
  `;
  console.log(`checking ${products.length} home pages for a pricing page`);
  let found = 0;
  let unreadable = 0;
  await mapLimit(products, 8, async (product, n) => {
    const pricing = await sitePricing(product.website).catch(() => null);
    if (pricing === null) unreadable++;
    if (pricing) found++;
    // An unreadable page stays null (unknown); a re-run tries it again.
    if (pricing !== null) await sql`update products set has_pricing = ${pricing} where id = ${product.id}`;
    if ((n + 1) % 250 === 0) console.log(`  ${n + 1}/${products.length}, ${found} with pricing`);
  });
  console.log(`done: ${found} with pricing, ${unreadable} unreadable`);
  await scoreProducts({ log: console.log });
  await sql.end();
}

main().catch(async (err) => {
  console.error(err);
  await sql.end();
  process.exit(1);
});
