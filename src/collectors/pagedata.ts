import { sql } from "@/lib/db";
import { fetchText, sleep } from "@/lib/http";
import type { Source } from "@/lib/store";

type JsonObject = Record<string, unknown>;

/**
 * Objects in the React Server Components payload a Next.js App Router page streams inline
 * (`self.__next_f.push([1, "..."])`) that pass `test`, depth-first.
 */
export function flightObjects(html: string, test: (o: JsonObject) => boolean): JsonObject[] {
  const chunks: string[] = [];
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      chunks.push(JSON.parse(match[1]) as string);
    } catch {
      // Not a plain string literal; the rows we read never live in one.
    }
  }

  const found: JsonObject[] = [];
  const walk = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value && typeof value === "object") {
      if (test(value as JsonObject)) found.push(value as JsonObject);
      Object.values(value).forEach(walk);
    }
  };

  // Rows are "id:value\n", except text rows ("id:T<hex byte length>,<text>"), which have no newline and can
  // contain any character. The rows holding data are JSON.
  const buf = Buffer.from(chunks.join(""), "utf8");
  let pos = 0;
  while (pos < buf.length) {
    const colon = buf.indexOf(0x3a, pos);
    if (colon < 0) break;
    if (!/^[0-9a-f]*$/.test(buf.toString("latin1", pos, colon))) {
      // Lost track of the rows; pick up again at the next line.
      const next = buf.indexOf(0x0a, pos);
      if (next < 0) break;
      pos = next + 1;
      continue;
    }
    if (buf[colon + 1] === 0x54) {
      const comma = buf.indexOf(0x2c, colon + 2);
      const length = parseInt(buf.toString("latin1", colon + 2, comma), 16);
      if (comma < 0 || Number.isNaN(length)) break;
      pos = comma + 1 + length;
      continue;
    }
    const newline = buf.indexOf(0x0a, colon + 1);
    const end = newline < 0 ? buf.length : newline;
    const value = buf.toString("utf8", colon + 1, end);
    if (value.startsWith("[") || value.startsWith("{")) {
      try {
        walk(JSON.parse(value));
      } catch {
        // A module row that only looks like JSON.
      }
    }
    pos = end + 1;
  }
  return found;
}

/** The JSON-LD blocks of a page, flattened out of any `@graph`. */
export function jsonLd(html: string): JsonObject[] {
  const out: JsonObject[] = [];
  for (const match of html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    try {
      const doc = JSON.parse(match[1]) as JsonObject | JsonObject[];
      for (const item of Array.isArray(doc) ? doc : [doc]) {
        out.push(...(Array.isArray(item["@graph"]) ? (item["@graph"] as JsonObject[]) : [item]));
      }
    } catch {
      // Malformed block; skip it.
    }
  }
  return out;
}

/** Page URLs listed in a sitemap, with their lastmod when given. */
export async function sitemapUrls(url: string): Promise<{ loc: string; lastmod: string | null }[]> {
  const page = await fetchText(url, { timeoutMs: 120_000, maxBytes: 50_000_000 });
  if (page.status !== 200) throw new Error(`HTTP ${page.status} for ${url}`);
  return [...page.text.matchAll(/<url>\s*<loc>\s*([^<\s]+)\s*<\/loc>(?:\s*<lastmod>\s*([^<\s]+))?/g)].map((m) => ({
    loc: m[1].replace(/&amp;/g, "&"),
    lastmod: m[2] ?? null,
  }));
}

/** Product links are sometimes typed without a scheme ("acme.com"). */
export function withScheme(url: unknown): string | null {
  if (typeof url !== "string" || !url.trim()) return null;
  const trimmed = url.trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed.replace(/^\/+/, "")}`;
}

/**
 * One request at a time, starting at least `ms` apart. Awaiting it before each request keeps a fast site
 * at one request per `ms` without adding the delay on top of a slow site's response time.
 */
export function pacer(ms: number): () => Promise<void> {
  let last = 0;
  return async () => {
    const wait = last + ms - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
  };
}

/** External ids already saved for a source, so page-by-page collectors fetch only what's new. */
export async function knownIds(source: Source): Promise<Set<string>> {
  const rows = await sql<{ external_id: string }[]>`select external_id from launches where source = ${source}`;
  return new Set(rows.map((r) => r.external_id));
}
