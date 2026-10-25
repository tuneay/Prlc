import { fetchText } from "@/lib/http";

/** The robots.txt rules that apply to PrLc, and the sitemaps the site lists. */
export type Robots = { allowed: (url: URL) => boolean; sitemaps: string[] };

/** The product token in our user agent, which robots.txt groups are matched against. */
const AGENT = "prlc";

const ALLOW_ALL: Robots = { allowed: () => true, sitemaps: [] };
const DISALLOW_ALL: Robots = { allowed: () => false, sitemaps: [] };

type Rule = { allow: boolean; path: string; re: RegExp };

function patternToRegExp(path: string): RegExp {
  const anchored = path.endsWith("$");
  const body = (anchored ? path.slice(0, -1) : path)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/** RFC 9309: the group for our token (else the `*` group), longest matching rule wins, Allow wins ties. */
export function parseRobots(text: string): Robots {
  const groups: { agents: string[]; rules: Rule[] }[] = [];
  const sitemaps: string[] = [];
  let current: (typeof groups)[number] | null = null;
  let inAgentLines = false;

  for (const raw of text.split(/\r?\n/)) {
    const m = raw.replace(/#.*/, "").match(/^\s*([a-z-]+)\s*:\s*(.*?)\s*$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2];
    if (field === "user-agent") {
      if (!current || !inAgentLines) groups.push((current = { agents: [], rules: [] }));
      current.agents.push(value.toLowerCase().split("/")[0].trim());
      inAgentLines = true;
      continue;
    }
    inAgentLines = false;
    if (field === "sitemap" && value) sitemaps.push(value);
    // An empty Disallow allows everything, so it adds no rule.
    else if ((field === "allow" || field === "disallow") && current && value) {
      current.rules.push({ allow: field === "allow", path: value, re: patternToRegExp(value) });
    }
  }

  const ours = groups.filter((g) => g.agents.includes(AGENT));
  const rules = (ours.length > 0 ? ours : groups.filter((g) => g.agents.includes("*"))).flatMap((g) => g.rules);
  return {
    sitemaps,
    allowed: (url) => {
      const target = `${url.pathname}${url.search}`;
      let best: Rule | null = null;
      for (const rule of rules) {
        if (!rule.re.test(target)) continue;
        if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow)) {
          best = rule;
        }
      }
      return best?.allow ?? true;
    },
  };
}

export async function fetchRobots(base: URL): Promise<Robots> {
  try {
    const res = await fetchText(new URL("/robots.txt", base).toString(), {
      retries: 0,
      timeoutMs: 8_000,
      maxBytes: 500_000,
    });
    if (res.status >= 500) return DISALLOW_ALL;
    // Client-rendered sites answer every path, robots.txt included, with their index.html.
    if (res.status >= 400 || /^\s*</.test(res.text)) return ALLOW_ALL;
    return parseRobots(res.text);
  } catch {
    // Unreachable robots.txt: stay on the home page, as RFC 9309 asks.
    return DISALLOW_ALL;
  }
}

const locs = (xml: string) =>
  [...xml.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map((m) => m[1].replace(/&amp;/g, "&"));

/** Sub-sitemaps that list a site's own pages rather than its posts, products or media. */
const PAGES_SITEMAP = /page|static|main|general|default|site/i;
const BULK_SITEMAP = /post|blog|article|news|product|tag|categor|author|image|video|collection|doc/i;

/**
 * Page URLs from the site's sitemap: the ones robots.txt lists, else /sitemap.xml.
 * Follows one sitemap index level, preferring the sub-sitemap of plain pages. At most 2 requests.
 */
export async function sitemapPages(base: URL, robots: Robots): Promise<string[]> {
  const listed = robots.sitemaps.filter((u) => URL.canParse(u));
  const first = listed[0] ?? new URL("/sitemap.xml", base).toString();
  if (listed.length === 0 && !robots.allowed(new URL(first))) return [];

  const read = async (url: string) => {
    const res = await fetchText(url, { retries: 0, timeoutMs: 10_000, maxBytes: 5_000_000 }).catch(() => null);
    return res && res.status === 200 && /<(urlset|sitemapindex)[\s>]/i.test(res.text) ? res.text : null;
  };
  const xml = await read(first);
  if (!xml) return [];
  if (!/<sitemapindex[\s>]/i.test(xml)) return locs(xml);

  const children = locs(xml);
  const child =
    children.find((u) => PAGES_SITEMAP.test(u) && !BULK_SITEMAP.test(u)) ??
    children.find((u) => !BULK_SITEMAP.test(u)) ??
    children[0];
  const inner = child ? await read(child) : null;
  return inner ? locs(inner) : [];
}
