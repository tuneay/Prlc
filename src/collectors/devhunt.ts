import { fetchText, RateLimitedError } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { flightObjects, jsonLd, knownIds, pacer, sitemapUrls, withScheme } from "./pagedata";

const BASE = "https://devhunt.org";

/** The tool row a DevHunt tool page streams in its RSC payload. */
type Tool = {
  id: string;
  slug: string;
  name: string;
  slogan: string | null;
  demo_url: string | null;
  github_url: string | null;
  launch_date: string | null;
  votes_count: number | null;
  comments_count: number | null;
  owner_id: string | null;
  product_categories: { name: string }[] | string | null;
};

type Profile = { id: string; full_name: string | null; username: string | null; social_url: string | null };

function parseTool(html: string, slug: string): LaunchInput | null {
  const tools = flightObjects(html, (o) => o.slug === slug && "demo_url" in o) as unknown as Tool[];
  const tool = tools.find((t) => Array.isArray(t.product_categories)) ?? tools[0];
  const app = jsonLd(html).find((d) => d["@type"] === "SoftwareApplication");
  const name = tool?.name ?? (typeof app?.name === "string" ? app.name : null);
  if (!name) return null;

  const sameAs = Array.isArray(app?.sameAs) ? app.sameAs[0] : app?.sameAs;
  const owner = tool?.owner_id
    ? (flightObjects(html, (o) => o.id === tool.owner_id && "full_name" in o)[0] as Profile | undefined)
    : undefined;
  const categories = Array.isArray(tool?.product_categories) ? tool.product_categories.map((c) => c.name) : [];
  return {
    source: "devhunt",
    externalId: slug,
    name,
    tagline: tool?.slogan ?? (typeof app?.description === "string" ? app.description : null),
    url: `${BASE}/tool/${slug}`,
    // A repo is a last resort; the homepage rescue looks for the site it declares.
    website: withScheme(tool?.demo_url || sameAs || tool?.github_url),
    author: owner?.full_name || owner?.username || null,
    score: tool?.votes_count ?? null,
    categories: categories.filter(Boolean),
    launchedAt: tool?.launch_date ? new Date(tool.launch_date) : null,
    raw: {
      id: tool?.id,
      github: tool?.github_url,
      comments: tool?.comments_count,
      maker: owner ? { username: owner.username, social: owner.social_url } : null,
    },
  };
}

/**
 * DevHunt tools, read page by page from the tools sitemap. Only pages not saved yet are fetched, so a long
 * first import can be stopped and resumed (`limit` pages per run).
 */
export async function collectDevHunt(opts: { limit?: number } = {}, log = console.log) {
  const slugs = (await sitemapUrls(`${BASE}/sitemaps/tools.xml`))
    .map((u) => u.loc.match(/\/tool\/([^/?#]+)$/)?.[1])
    .filter((slug) => slug !== undefined);
  const known = await knownIds("devhunt");
  const todo = slugs.filter((slug) => !known.has(slug)).slice(0, opts.limit ?? Infinity);
  log(`${slugs.length} DevHunt tools, ${slugs.length - known.size} not saved yet, reading ${todo.length}`);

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
      const page = await fetchText(`${BASE}/tool/${slug}`, { timeoutMs: 30_000, maxBytes: 5_000_000 });
      const launch = page.status === 200 ? parseTool(page.text, slug) : null;
      if (launch) pending.push(launch);
      else failed++;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        rateLimited = true;
        log(`DevHunt rate limited after ${i} pages, stopping`);
        break;
      }
      failed++;
      log(`  ${slug} failed: ${String(err)}`);
    }
    if (pending.length >= 50) await flush();
    if ((i + 1) % 250 === 0) log(`  ${i + 1}/${todo.length} pages, ${newLaunches} new launches`);
  }
  await flush();
  return { tools: slugs.length, read: todo.length, newLaunches, failed, rateLimited };
}
