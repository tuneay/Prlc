import * as cheerio from "cheerio";
import { XMLParser } from "fast-xml-parser";
import { sql } from "@/lib/db";
import { fetchText, RateLimitedError, resolveRedirect, sleep } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { cleanWebsite } from "@/lib/urls";

const BASE = "https://www.producthunt.com";

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "" });

type AtomEntry = {
  id: string;
  published?: string;
  title?: string | { "#text": string };
  link?: { href: string; rel?: string } | { href: string; rel?: string }[];
  content?: string | { "#text": string };
  author?: { name?: string };
};

/** Parses a Product Hunt Atom feed (live or archived) into launches. */
export function parseFeed(body: string, category?: string): LaunchInput[] {
  let doc;
  try {
    doc = xml.parse(body);
  } catch {
    return [];
  }
  const raw = doc?.feed?.entry;
  const entries: AtomEntry[] = Array.isArray(raw) ? raw : raw ? [raw] : [];

  const launches: LaunchInput[] = [];
  for (const entry of entries) {
    const postId = String(entry.id).match(/Post\/(\d+)/)?.[1];
    const title = text(entry.title);
    if (!postId || !title) continue;

    const links = Array.isArray(entry.link) ? entry.link : entry.link ? [entry.link] : [];
    const page = links.find((l) => !l.rel || l.rel === "alternate")?.href ?? null;

    // Until ~2022 the title was "Name — tagline" and the body quoted the maker's first comment.
    const [name, titleTagline] = title.split(/\s+—\s+/, 2);
    const $ = cheerio.load(text(entry.content));
    const firstParagraph = $("p").first().text().replace(/\s+/g, " ").trim();
    const isBodyTagline = firstParagraph && !/^[“"]/.test(firstParagraph) && !/^Discussion\s*\|/.test(firstParagraph);
    const tagline = titleTagline?.trim() || (isBodyTagline ? firstParagraph : null);

    launches.push({
      source: "producthunt",
      externalId: postId,
      name,
      tagline,
      url: page,
      author: entry.author?.name ?? null,
      categories: category ? [category] : [],
      launchedAt: entry.published ? new Date(entry.published) : null,
    });
  }
  return launches;
}

function text(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value === "object" && "#text" in value) return String(value["#text"]).trim();
  return "";
}

/** Category slugs listed on producthunt.com/categories. Each has its own feed. */
export async function listCategories(): Promise<string[]> {
  const page = await fetchText(`${BASE}/categories`);
  if (page.status !== 200) return [];
  const slugs = new Set<string>();
  for (const [, slug] of page.text.matchAll(/href="\/categories\/([a-z0-9-]+)"/g)) slugs.add(slug);
  return [...slugs].sort();
}

/** Reads the main feed plus every category feed. Each feed holds the latest ~50 posts. */
export async function collectFeeds(log = console.log) {
  const main = await fetchText(`${BASE}/feed`);
  const launches = parseFeed(main.text);
  const mainIds = new Set(launches.map((l) => l.externalId));
  log(`main feed: ${launches.length} posts`);

  const categories = await listCategories();
  log(`${categories.length} categories`);
  let failed = 0;
  let realFeeds = 0;
  for (const [i, slug] of categories.entries()) {
    try {
      const page = await fetchText(`${BASE}/feed?category=${slug}`);
      const posts = parseFeed(page.text, slug);
      // Slugs without their own feed fall back to the main feed; don't tag those posts with the slug.
      const fromMain = posts.filter((p) => mainIds.has(p.externalId)).length;
      if (posts.length > 0 && fromMain / posts.length < 0.9) {
        launches.push(...posts);
        realFeeds++;
      }
    } catch (err) {
      if (err instanceof RateLimitedError) {
        log(`rate limited after ${i} category feeds, stopping`);
        break;
      }
      failed++;
    }
    if ((i + 1) % 50 === 0) log(`  ${i + 1}/${categories.length} category feeds`);
    await sleep(500);
  }

  const saved = await saveLaunches(launches);
  return { categoryFeeds: realFeeds, failedFeeds: failed, posts: saved.total, newPosts: saved.inserted };
}

/**
 * Follows /r/p/{id} for posts without a website. robots.txt allows this path.
 * Stops early when Product Hunt rate-limits us; the next run picks up where this one left off.
 */
export async function resolveWebsites(limit: number, log = console.log) {
  const pending = await sql<{ id: number; external_id: string }[]>`
    select id, external_id from launches
    where source = 'producthunt' and website is null and resolve_error is null
    order by launched_at desc nulls last
    limit ${limit}
  `;
  log(`resolving ${pending.length} Product Hunt links`);

  let resolved = 0;
  let failed = 0;
  let delay = 1_200;
  let strikes = 0;
  let stopped = false;
  for (const [i, launch] of pending.entries()) {
    try {
      const { status, location } = await resolveRedirect(`${BASE}/r/p/${launch.external_id}`);
      const website = cleanWebsite(location);
      if (website && !website.startsWith(BASE)) {
        await sql`update launches set website = ${website} where id = ${launch.id}`;
        resolved++;
      } else {
        await sql`update launches set resolve_error = ${`HTTP ${status}`} where id = ${launch.id}`;
        failed++;
      }
      strikes = 0;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        // Product Hunt throttles bursts (~70 links) for several minutes. Back off, slow down, keep going.
        if (++strikes > 4) {
          stopped = true;
          log(`still rate limited after ${i} links, stopping until the next run`);
          break;
        }
        const pause = 120_000 * strikes;
        delay = Math.min(delay * 1.5, 6_000);
        log(`rate limited (HTTP ${err.status}) after ${i} links, pausing ${pause / 1000}s`);
        await sleep(pause);
        continue;
      }
      failed++;
    }
    if ((i + 1) % 100 === 0) log(`  ${i + 1}/${pending.length} (${resolved} resolved)`);
    await sleep(delay);
  }

  return { pending: pending.length, resolved, failed, rateLimited: stopped };
}
