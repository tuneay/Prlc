import { sql } from "@/lib/db";
import { fetchText, RateLimitedError } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { flightObjects, pacer, sitemapUrls, withScheme } from "./pagedata";

const BASE = "https://www.tinylaunch.com";

type Launch = {
  launch_id: number;
  name: string;
  tagline: string | null;
  url: string | null;
  logo_url: string | null;
  upvotes: number | null;
  number_of_comments: number | null;
  /** "$D2026-10-19T07:00:00.000Z", the RSC payload's encoding of a Date. */
  date: string | null;
  maker_name: string | null;
  maker_x_handle: string | null;
  category_name: string | null;
};

const isLaunch = (o: Record<string, unknown>) =>
  typeof o.launch_id === "number" && typeof o.name === "string" && "url" in o && "maker_name" in o;

/** Launches embedded in an archive page, with their page slugs ("/launch/22359-udonboost"). */
function parseLaunches(html: string, archive: string): LaunchInput[] {
  const slugs = new Map([...html.matchAll(/href="\/launch\/((\d+)-[^"/?#]+)"/g)].map((m) => [m[2], m[1]]));
  const byId = new Map<string, LaunchInput>();
  for (const l of flightObjects(html, isLaunch) as unknown as Launch[]) {
    const id = String(l.launch_id);
    if (byId.has(id)) continue;
    const date = typeof l.date === "string" ? new Date(l.date.replace(/^\$D/, "")) : null;
    // Sidebars can show upcoming launches; they're saved once their own day is archived.
    if (date && date.getTime() > Date.now()) continue;
    byId.set(id, {
      source: "tinylaunch",
      externalId: id,
      name: l.name,
      tagline: l.tagline,
      url: `${BASE}/launch/${slugs.get(id) ?? id}`,
      website: withScheme(l.url),
      author: l.maker_name,
      score: l.upvotes,
      categories: l.category_name ? [l.category_name] : [],
      launchedAt: date && !Number.isNaN(date.getTime()) ? date : null,
      raw: { archive, comments: l.number_of_comments, makerX: l.maker_x_handle, logo: l.logo_url },
    });
  }
  return [...byId.values()];
}

/**
 * TinyLaunch launches. Each launch day's archive page holds every launch of that day (one day a week since
 * early 2025, all older launches on the first day), so the whole history is ~140 requests. Archive days
 * already imported are skipped, except the two newest. Scheduled launches only show up once their day is
 * archived.
 */
export async function collectTinyLaunch(log = console.log) {
  const archives = (await sitemapUrls(`${BASE}/sitemap.xml`))
    .map((u) => u.loc.match(/\/launch-archive\/(\d{4})\/(\d{1,2})\/(\d{1,2})$/))
    .filter((m) => m !== null)
    .map((m) => ({ path: m[0], day: Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) }))
    .sort((a, b) => b.day - a.day);
  const done = new Set(
    (
      await sql<{ archive: string }[]>`
        select distinct raw->>'archive' as archive from launches where source = 'tinylaunch' and raw ? 'archive'
      `
    ).map((r) => r.archive),
  );
  const todo = archives.filter((a, i) => i < 2 || !done.has(a.path));
  log(`${archives.length} TinyLaunch archive days, ${todo.length} to read`);

  let launches = 0;
  let newLaunches = 0;
  let rateLimited = false;
  const pace = pacer(1_000);
  for (const [i, archive] of todo.entries()) {
    await pace();
    try {
      const page = await fetchText(`${BASE}${archive.path}`, { timeoutMs: 60_000, maxBytes: 30_000_000 });
      if (page.status !== 200) {
        log(`  ${archive.path}: HTTP ${page.status}`);
        continue;
      }
      const saved = await saveLaunches(parseLaunches(page.text, archive.path));
      launches += saved.total;
      newLaunches += saved.inserted;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        rateLimited = true;
        log(`TinyLaunch rate limited after ${i} archive days, stopping`);
        break;
      }
      log(`  ${archive.path} failed: ${String(err)}`);
    }
    if ((i + 1) % 20 === 0) log(`  ${i + 1}/${todo.length} archive days, ${newLaunches} new launches`);
  }
  return { archiveDays: archives.length, read: todo.length, launches, newLaunches, rateLimited };
}
