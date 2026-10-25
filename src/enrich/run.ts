import { sql } from "@/lib/db";
import { mapLimit, RateLimitedError } from "@/lib/http";
import { CRAWL_VERSION, findContacts, findProfile } from "./contacts";
import { githubBlocked } from "./github";
import { closeBrowser } from "./render";

type EnrichOptions = {
  limit: number;
  concurrency?: number;
  /** Re-check products that an older crawl version left without an email, instead of unchecked ones. */
  retryMissing?: boolean;
};

/** Looks up contacts, logo and description for products not checked yet, newest launches first. */
export async function enrichProducts(opts: EnrichOptions, log = console.log) {
  const products = await sql<{ id: number; key: string; website: string; hn_authors: string[] }[]>`
    select p.id, p.key, p.website,
      coalesce(array_agg(distinct l.author) filter (where l.source = 'showhn' and l.author is not null), '{}') as hn_authors
    from products p
    left join launches l on l.product_id = p.id
    where ${
      opts.retryMissing
        ? sql`p.contacts_checked_at is not null
            and coalesce(p.contacts_version, 1) < ${CRAWL_VERSION}
            and not exists (select 1 from contacts c where c.product_id = p.id and c.kind = 'email')
            -- GitHub-hosted products mostly come back for the API lookup: no use while its limit is used up.
            ${githubBlocked() ? sql`and p.key not like 'github.com/%'` : sql``}`
        : sql`p.contacts_checked_at is null`
    }
    group by p.id
    order by p.launched_at desc nulls last
    limit ${opts.limit}
  `;
  log(`finding contacts for ${products.length} ${opts.retryMissing ? "products still without an email" : "products"}`);

  let withEmail = 0;
  let withLogo = 0;
  let failed = 0;
  let deferred = 0;
  try {
    await mapLimit(products, opts.concurrency ?? 6, async (product, i) => {
      if (opts.retryMissing && product.key.startsWith("github.com/") && githubBlocked()) {
        deferred++;
        return;
      }
      try {
        const { contacts, profile, complete, pricing } = await findContacts({
          website: product.website,
          hnAuthors: product.hn_authors,
        });
        if (contacts.length > 0) {
          await sql`
            insert into contacts ${sql(
              contacts.map((c) => ({ product_id: product.id, kind: c.kind, value: c.value, found_on: c.foundOn })),
            )}
            on conflict (product_id, kind, value) do nothing
          `;
        }
        if (contacts.some((c) => c.kind === "email")) withEmail++;
        if (profile.logoUrl) withLogo++;
        await sql`
          update products set
            contacts_checked_at = now(),
            contacts_error = null,
            -- An incomplete check (GitHub API limit) stays eligible for --retry-missing.
            contacts_version = ${complete ? CRAWL_VERSION : null},
            logo_url = coalesce(${profile.logoUrl}, logo_url),
            description = coalesce(${profile.description}, description),
            has_pricing = coalesce(${pricing}, has_pricing),
            profile_checked_at = now()
          where id = ${product.id}
        `;
      } catch (err) {
        // A rate-limited lookup (GitHub without a token) is retried on a later run.
        if (err instanceof RateLimitedError) {
          deferred++;
          return;
        }
        failed++;
        const message = err instanceof Error ? err.message : String(err);
        await sql`
          update products set
            contacts_checked_at = now(),
            contacts_error = ${message.slice(0, 300)},
            contacts_version = ${CRAWL_VERSION},
            profile_checked_at = now()
          where id = ${product.id}
        `;
      }
      if ((i + 1) % 100 === 0) log(`  ${i + 1}/${products.length}, ${withEmail} with email`);
    });
  } finally {
    await closeBrowser();
  }
  return { checked: products.length, withEmail, withLogo, failed, deferred };
}

/** Logo and description for products checked before those were recorded: the home page only, no crawl. */
export async function fillProfiles(opts: { limit: number; concurrency?: number }, log = console.log) {
  const products = await sql<{ id: number; website: string }[]>`
    select id, website from products
    where contacts_checked_at is not null and profile_checked_at is null
    order by launched_at desc nulls last
    limit ${opts.limit}
  `;
  log(`reading logo and description for ${products.length} products`);

  let withLogo = 0;
  let withDescription = 0;
  let failed = 0;
  let deferred = 0;
  await mapLimit(products, opts.concurrency ?? 6, async (product, i) => {
    try {
      const profile = await findProfile(product.website);
      if (profile.logoUrl) withLogo++;
      if (profile.description) withDescription++;
      await sql`
        update products set
          logo_url = coalesce(${profile.logoUrl}, logo_url),
          description = coalesce(${profile.description}, description),
          profile_checked_at = now()
        where id = ${product.id}
      `;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        deferred++;
        return;
      }
      failed++;
      await sql`update products set profile_checked_at = now() where id = ${product.id}`;
    }
    if ((i + 1) % 100 === 0) log(`  ${i + 1}/${products.length}, ${withLogo} with a logo`);
  });
  return { checked: products.length, withLogo, withDescription, failed, deferred };
}
