import * as cheerio from "cheerio";
import { sql } from "@/lib/db";
import { fetchJson, USER_AGENT } from "@/lib/http";
import type { Source } from "@/lib/store";
import { cleanWebsite, skipReason } from "@/lib/urls";

/** Labels too common to tie a link to a product ("docs.acme.com" matches on "acme", not "docs"). */
const GENERIC = new Set([
  "www", "app", "apps", "docs", "doc", "blog", "api", "get", "try", "use", "dev", "web", "site", "home", "the",
  "demo", "beta", "play", "run", "code", "lab", "labs", "tool", "tools", "show", "main", "online", "cloud",
  "studio", "project", "github", "gitlab", "com", "org", "net", "static",
  // Route names on the platforms themselves: youtube.com/watch, npmjs.com/package, x.com/acme/status...
  "watch", "shorts", "status", "comments", "package", "projects", "crates", "spaces", "models", "datasets",
  "company", "profile", "share", "public", "artifacts", "abs", "pdf", "records", "embed", "channel", "user",
  "users", "posts", "post", "tree", "blob", "releases", "wiki", "detail",
]);

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Words that identify a skipped launch: its name, plus the owner and repo ("github.com/acme/tool"), or the
 * subdomain ("tool.vercel.app").
 */
function identifiers(name: string, website: string): string[] {
  const url = new URL(website);
  const hostLabels = url.hostname.replace(/^www\./, "").split(".").slice(0, -2);
  const path = url.pathname.split("/").filter(Boolean).slice(0, 2);
  return [name, ...hostLabels, ...path]
    .map(normalize)
    .filter((word) => word.length >= 3 && !GENERIC.has(word));
}

/** The link's domain names the product: "acme.dev" or "getacme.com" for a repo called "acme". */
function linkMatches(link: URL, words: string[]): boolean {
  const labels = link.hostname
    .replace(/^www\./, "")
    .split(".")
    .slice(0, -1)
    .map(normalize)
    .filter((label) => label.length >= 3 && !GENERIC.has(label));
  const related = (a: string, b: string) => a === b || (b.length >= 4 && a.includes(b));
  return labels.some((label) => words.some((word) => related(label, word) || related(word, label)));
}

/** A link in the Show HN post text that points to the product's own site. */
export function homepageFromText(text: string | null, name: string, website: string): string | null {
  if (!text) return null;
  const words = identifiers(name, website);
  const $ = cheerio.load(text);
  for (const el of $("a[href]").toArray()) {
    const link = cleanWebsite($(el).attr("href"));
    if (!link || skipReason(link)) continue;
    const url = new URL(link);
    if (linkMatches(url, words)) return url.origin;
  }
  return null;
}

/** Thrown when the GitHub API quota is used up; the remaining repos are tried on a later run. */
class GithubLimitError extends Error {}

let githubBlockedUntil = 0;

/** GitHub REST API. Uses GITHUB_TOKEN when set (5000 requests an hour instead of 60). Null on 404. */
async function github<T>(path: string): Promise<T | null> {
  if (Date.now() < githubBlockedUntil) throw new GithubLimitError();
  const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": USER_AGENT };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(`https://api.github.com${path}`, { headers, signal: AbortSignal.timeout(15_000) });
  // Quota used up, or a secondary rate limit: stop for this run instead of retrying.
  if (res.status === 429 || res.status === 403) {
    await res.body?.cancel();
    const retryAfter = Number(res.headers.get("retry-after"));
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    githubBlockedUntil = retryAfter
      ? Date.now() + retryAfter * 1000
      : reset
        ? reset * 1000
        : Date.now() + 15 * 60_000;
    throw new GithubLimitError();
  }
  if (res.status === 404 || res.status === 451) {
    await res.body?.cancel();
    return null;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${path}`);
  return (await res.json()) as T;
}

/** The homepage a repo or package declares on its host, for hosts that have one. Undefined when the host has none. */
async function declaredHomepage(website: string): Promise<string | null | undefined> {
  const url = new URL(website);
  const host = url.hostname.replace(/^www\./, "");
  const [first, second, ...rest] = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  if (!first) return undefined;

  if (host === "github.com") {
    if (!second) return (await github<{ blog: string | null }>(`/users/${encodeURIComponent(first)}`))?.blog;
    const repo = await github<{ homepage: string | null }>(
      `/repos/${encodeURIComponent(first)}/${encodeURIComponent(second.replace(/\.git$/, ""))}`,
    );
    return repo?.homepage;
  }
  if (host === "codeberg.org" && second) {
    const repo = `${encodeURIComponent(first)}/${encodeURIComponent(second)}`;
    return (await fetchOptional<{ website: string }>(`https://codeberg.org/api/v1/repos/${repo}`))?.website;
  }
  if (host === "npmjs.com" && first === "package" && second) {
    const name = second.startsWith("@") && rest[0] ? `${second}/${rest[0]}` : second;
    return (await fetchOptional<{ homepage?: string }>(`https://registry.npmjs.org/${encodeURIComponent(name)}`))
      ?.homepage;
  }
  if (host === "pypi.org" && first === "project" && second) {
    type Info = { home_page: string | null; project_urls: Record<string, string> | null };
    const data = await fetchOptional<{ info: Info }>(`https://pypi.org/pypi/${encodeURIComponent(second)}/json`);
    const urls = Object.entries(data?.info.project_urls ?? {});
    return urls.find(([label]) => /^home(\s*page)?$/i.test(label))?.[1] ?? data?.info.home_page;
  }
  if (host === "crates.io" && first === "crates" && second) {
    const crate = encodeURIComponent(second);
    return (await fetchOptional<{ crate: { homepage: string | null } }>(`https://crates.io/api/v1/crates/${crate}`))
      ?.crate.homepage;
  }
  return undefined;
}

async function fetchOptional<T>(url: string): Promise<T | null> {
  try {
    return await fetchJson<T>(url, { retries: 1 });
  } catch (err) {
    if (String(err).includes("HTTP 404")) return null;
    throw err;
  }
}

type Candidate = { id: string; name: string; website: string; text: string | null };

/**
 * Gives skipped launches a product site of their own where one is declared: a matching link in the Show HN
 * post, or the homepage of the GitHub repo or package. The launch keeps the original link in
 * original_website, and the next linkLaunches() run attaches it to the product for its new site. Each launch
 * is checked once; lookups cut short by the GitHub API limit are retried on a later run.
 */
export async function rescueHomepages(opts: { source?: Source } = {}, log = console.log) {
  const rows = await sql<Candidate[]>`
    select id, name, website, raw->>'text' as text
    from launches
    where homepage_checked_at is null and website is not null
      and (product_id is null or skip_reason is not null)
      ${opts.source ? sql`and source = ${opts.source}` : sql``}
    order by launched_at desc nulls last
  `;
  const candidates = rows.filter((row) => skipReason(row.website));

  // Launches of the same repo share one lookup.
  const declared = new Map<string, string | null | undefined>();
  let rescued = 0;
  let deferred = 0;
  for (const launch of candidates) {
    let homepage = homepageFromText(launch.text, launch.name, launch.website);
    if (!homepage) {
      const lookupKey = launch.website.toLowerCase().split(/[?#]/)[0].replace(/\/$/, "");
      if (!declared.has(lookupKey)) {
        try {
          declared.set(lookupKey, await declaredHomepage(launch.website));
        } catch (err) {
          if (!(err instanceof GithubLimitError)) log(`  homepage lookup failed for ${launch.website}: ${String(err)}`);
          deferred++;
          continue;
        }
      }
      const raw = declared.get(lookupKey)?.trim();
      // Homepage fields are often written without a scheme ("acme.dev").
      const site = cleanWebsite(raw && !/^[a-z][a-z0-9+.-]*:/i.test(raw) ? `https://${raw}` : raw);
      if (site && !skipReason(site)) homepage = site;
    }

    if (homepage) {
      await sql`
        update launches set original_website = website, website = ${homepage}, skip_reason = null,
          homepage_checked_at = now()
        where id = ${launch.id}
      `;
      rescued++;
    } else {
      await sql`update launches set homepage_checked_at = now() where id = ${launch.id}`;
    }
  }
  if (deferred > 0) log(`  ${deferred} homepage lookups deferred (GitHub API limit or errors)`);
  return { candidates: candidates.length, rescued, deferred };
}
