import { fetchJson, sleep } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { cleanWebsite, fallbackName } from "@/lib/urls";
import { rescueHomepages } from "./homepage";

const API = "https://hn.algolia.com/api/v1/search_by_date";

type Hit = {
  objectID: string;
  title: string;
  url: string | null;
  /** Post body (HTML). Show HN posts with a link can have one too, often with the product's own site. */
  story_text: string | null;
  author: string;
  points: number | null;
  num_comments: number | null;
  created_at_i: number;
};

/** "Show HN: Foo – A tool for bar" → name "Foo", tagline "A tool for bar". */
export function splitTitle(title: string, website: string): { name: string; tagline: string | null } {
  const rest = title.replace(/^show hn\s*[:\-–—]\s*/i, "").trim();
  const match = rest.match(/^(.+?)\s+[–—-]\s+(.+)$/) ?? rest.match(/^(.+?)[:,]\s+(.+)$/);
  if (match && match[1].length <= 40) return { name: match[1].trim(), tagline: match[2].trim() };
  // "I built a thing that does X": no short name to pull out, so use the domain or repo name.
  if (rest.length <= 40) return { name: rest, tagline: null };
  return { name: fallbackName(website), tagline: rest };
}

/** Show HN posts from the last `days` days that link to a product. */
export async function collectShowHN(days: number, log = console.log) {
  const since = Math.floor(Date.now() / 1000) - days * 86_400;
  let before = Math.floor(Date.now() / 1000) + 1;
  const hits: Hit[] = [];

  // Algolia returns at most 1000 hits per query, so walk backwards in time.
  for (;;) {
    const filters = encodeURIComponent(`created_at_i>${since},created_at_i<${before}`);
    const page = await fetchJson<{ hits: Hit[] }>(
      `${API}?tags=show_hn&hitsPerPage=1000&numericFilters=${filters}`,
    );
    hits.push(...page.hits);
    if (page.hits.length < 1000) break;
    before = page.hits[page.hits.length - 1].created_at_i;
    await sleep(300);
  }
  log(`${hits.length} Show HN posts in the last ${days} days`);

  const launches: LaunchInput[] = [];
  for (const hit of hits) {
    const website = cleanWebsite(hit.url);
    if (!website || new URL(website).hostname === "news.ycombinator.com") continue;
    const { name, tagline } = splitTitle(hit.title, website);
    launches.push({
      source: "showhn",
      externalId: hit.objectID,
      name,
      tagline,
      url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
      website,
      author: hit.author,
      score: hit.points,
      launchedAt: new Date(hit.created_at_i * 1000),
      raw: { title: hit.title, comments: hit.num_comments, text: hit.story_text },
    });
  }
  const saved = await saveLaunches(launches);
  // Posts that link to a GitHub repo, a *.vercel.app demo... get the product's own site while the text is fresh.
  const { rescued, deferred } = await rescueHomepages({ source: "showhn" }, log);
  return { posts: hits.length, withWebsite: launches.length, newPosts: saved.inserted, rescued, deferred };
}
