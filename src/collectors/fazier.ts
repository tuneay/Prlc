import { fetchText, RateLimitedError } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { knownIds, pacer, sitemapUrls, withScheme } from "./pagedata";

const BASE = "https://fazier.com";

/** The launch object a Fazier launch page carries in its __NEXT_DATA__. */
type FazierLaunch = {
  id: number;
  slug: string;
  name: string;
  tagline: string | null;
  product_url: string | null;
  launch_date: string | null;
  is_published: boolean;
  topics: { name: string }[] | null;
  upvotes_count: number | null;
  comments_count: number | null;
  pricing_type: string | null;
  category_type: string | null;
  twitter_url: string | null;
};

function parseLaunch(html: string): FazierLaunch | null {
  const json = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/)?.[1];
  if (!json) return null;
  try {
    return (JSON.parse(json).props?.pageProps?.initialData?.object?.launch as FazierLaunch | undefined) ?? null;
  } catch {
    return null;
  }
}

/**
 * Fazier launches, read page by page from the launches sitemap. Only pages not saved yet are fetched, so a
 * long first import can be stopped and resumed (`limit` pages per run). Fazier's terms forbid collecting
 * user data without consent, so makers aren't stored, only the product.
 */
export async function collectFazier(opts: { limit?: number } = {}, log = console.log) {
  const slugs = (await sitemapUrls(`${BASE}/launches/sitemap.xml`))
    .map((u) => u.loc.match(/\/launches\/([^/?#]+)$/)?.[1])
    .filter((slug) => slug !== undefined);
  const known = await knownIds("fazier");
  const todo = slugs.filter((slug) => !known.has(slug)).slice(0, opts.limit ?? Infinity);
  log(`${slugs.length} Fazier launches, ${slugs.length - known.size} not saved yet, reading ${todo.length}`);

  let pending: LaunchInput[] = [];
  let newLaunches = 0;
  let failed = 0;
  let rateLimited = false;
  const pace = pacer(1_000);
  const flush = async () => {
    newLaunches += (await saveLaunches(pending)).inserted;
    pending = [];
  };
  for (const [i, slug] of todo.entries()) {
    await pace();
    try {
      const page = await fetchText(`${BASE}/launches/${slug}`, { timeoutMs: 30_000 });
      const launch = page.status === 200 ? parseLaunch(page.text) : null;
      if (launch?.name) {
        pending.push({
          source: "fazier",
          externalId: slug,
          name: launch.name,
          tagline: launch.tagline,
          url: `${BASE}/launches/${slug}`,
          website: launch.is_published === false ? null : withScheme(launch.product_url),
          score: launch.upvotes_count,
          categories: (launch.topics ?? []).map((t) => t.name).filter(Boolean),
          launchedAt: launch.launch_date ? new Date(launch.launch_date) : null,
          raw: {
            id: launch.id,
            comments: launch.comments_count,
            pricing: launch.pricing_type,
            type: launch.category_type,
            x: launch.twitter_url,
          },
        });
      } else {
        failed++;
      }
    } catch (err) {
      if (err instanceof RateLimitedError) {
        rateLimited = true;
        log(`Fazier rate limited after ${i} pages, stopping`);
        break;
      }
      failed++;
      log(`  ${slug} failed: ${String(err)}`);
    }
    if (pending.length >= 50) await flush();
    if ((i + 1) % 250 === 0) log(`  ${i + 1}/${todo.length} pages, ${newLaunches} new launches`);
  }
  await flush();
  return { launches: slugs.length, read: todo.length, newLaunches, failed, rateLimited };
}
