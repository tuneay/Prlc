import { sql } from "@/lib/db";
import { fetchJson, fetchText, RateLimitedError, sleep } from "@/lib/http";
import { saveLaunches } from "@/lib/store";
import { parseFeed } from "./producthunt";

const CDX = "https://web.archive.org/cdx/search/cdx";

type BackfillOptions = { from: string; to?: string; limit?: number };

/**
 * Imports past Product Hunt launches from archive.org captures of the feed.
 * Each capture holds the ~50 posts that were in the feed that day.
 * Captures already imported are skipped, so the backfill can be stopped and resumed.
 */
export async function backfillFromArchive(opts: BackfillOptions, log = console.log) {
  const params = new URLSearchParams({
    url: "producthunt.com/feed",
    matchType: "prefix",
    output: "json",
    fl: "timestamp,original",
    filter: "statuscode:200",
    collapse: "digest",
    from: opts.from,
  });
  if (opts.to) params.set("to", opts.to);
  const rows = (await fetchJson<string[][]>(`${CDX}?${params}`, { timeoutMs: 180_000 })).slice(1);

  const done = new Set(
    (await sql<{ url: string; captured_at: string }[]>`select url, captured_at from archive_snapshots`).map(
      (r) => `${r.url} ${r.captured_at}`,
    ),
  );
  const todo = rows
    .filter(([ts, url]) => !done.has(`${url} ${ts}`))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, opts.limit ?? Infinity);
  log(`${rows.length} captures since ${opts.from}, ${todo.length} not imported yet`);

  let posts = 0;
  let newPosts = 0;
  let imported = 0;
  let rateLimited = false;
  for (const [i, [ts, url]] of todo.entries()) {
    try {
      const page = await fetchText(`https://web.archive.org/web/${ts}id_/${url}`, { timeoutMs: 60_000 });
      const category = new URL(url).searchParams.get("category") ?? undefined;
      const launches = page.status === 200 ? parseFeed(page.text, category) : [];
      const saved = await saveLaunches(launches);
      posts += saved.total;
      newPosts += saved.inserted;
      await sql`
        insert into archive_snapshots (url, captured_at, entries, error)
        values (${url}, ${ts}, ${launches.length}, ${page.status === 200 ? null : `HTTP ${page.status}`})
      `;
      imported++;
    } catch (err) {
      if (err instanceof RateLimitedError) {
        rateLimited = true;
        log(`archive.org rate limited after ${i} captures, stopping`);
        break;
      }
      log(`  capture ${ts} failed: ${String(err)}`);
    }
    if ((i + 1) % 25 === 0) log(`  ${i + 1}/${todo.length} captures, ${newPosts} new posts`);
    await sleep(1_000);
  }
  return { captures: rows.length, imported, posts, newPosts, rateLimited };
}
