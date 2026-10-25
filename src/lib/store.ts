import type postgres from "postgres";
import { sql } from "./db";
import { cleanWebsite, productKey, skipReason } from "./urls";

export type Source = "producthunt" | "showhn" | "yc" | "hnhiring" | "tinylaunch" | "fazier" | "devhunt" | "antler";

export type LaunchInput = {
  source: Source;
  externalId: string;
  name: string;
  tagline?: string | null;
  url?: string | null;
  website?: string | null;
  author?: string | null;
  score?: number | null;
  categories?: string[];
  launchedAt?: Date | null;
  raw?: unknown;
};

/** Inserts or refreshes launches. Returns how many rows were new. */
export async function saveLaunches(input: LaunchInput[]): Promise<{ total: number; inserted: number }> {
  // The same post shows up in several category feeds; one upsert can't touch a row twice.
  const merged = new Map<string, LaunchInput>();
  for (const item of input) {
    const id = `${item.source} ${item.externalId}`;
    const prev = merged.get(id);
    merged.set(id, prev ? { ...prev, categories: [...(prev.categories ?? []), ...(item.categories ?? [])] } : item);
  }
  const items = [...merged.values()];

  let inserted = 0;
  for (let i = 0; i < items.length; i += 500) {
    const rows = items.slice(i, i + 500).map((item) => ({
      source: item.source,
      external_id: item.externalId,
      name: item.name.slice(0, 300),
      tagline: item.tagline?.slice(0, 1000) ?? null,
      url: item.url ?? null,
      website: cleanWebsite(item.website),
      author: item.author ?? null,
      score: item.score ?? null,
      categories: [...new Set(item.categories ?? [])],
      launched_at: item.launchedAt ?? null,
      raw: item.raw === undefined ? null : sql.json(item.raw as postgres.JSONValue),
    }));
    const result = await sql<{ inserted: boolean }[]>`
      insert into launches ${sql(rows)}
      on conflict (source, external_id) do update set
        name = excluded.name,
        tagline = coalesce(excluded.tagline, launches.tagline),
        url = coalesce(excluded.url, launches.url),
        website = coalesce(launches.website, excluded.website),
        author = coalesce(excluded.author, launches.author),
        score = coalesce(excluded.score, launches.score),
        categories = array(select distinct unnest(launches.categories || excluded.categories)),
        launched_at = coalesce(launches.launched_at, excluded.launched_at),
        raw = coalesce(excluded.raw, launches.raw)
      returning (xmax = 0) as inserted
    `;
    inserted += result.filter((r) => r.inserted).length;
  }
  return { total: items.length, inserted };
}

/**
 * Attaches launches that have a website to a product, creating products as needed.
 * Links that aren't a product site of their own (see skipReason) are marked instead. Every run re-checks
 * the launches already linked or marked, so products linked before a rule existed, or by an older build,
 * are removed again.
 */
export async function linkLaunches(): Promise<{
  linked: number;
  newProducts: number;
  skipped: number;
  released: number;
  moved: number;
  removedProducts: number;
}> {
  const pruned = await pruneLaunches();
  const pending = await sql<
    { id: number; name: string; tagline: string | null; website: string; launched_at: Date | null }[]
  >`
    select id, name, tagline, website, launched_at
    from launches
    where product_id is null and website is not null and skip_reason is null
    order by launched_at asc nulls last
  `;

  let linked = 0;
  let newProducts = 0;
  for (const launch of pending) {
    const reason = skipReason(launch.website);
    if (reason) {
      await sql`update launches set skip_reason = ${reason} where id = ${launch.id}`;
      pruned.skipped++;
      continue;
    }
    const key = productKey(launch.website).key;
    const [product] = await sql<{ id: number; inserted: boolean }[]>`
      insert into products (key, name, tagline, website, launched_at)
      values (${key}, ${launch.name}, ${launch.tagline}, ${launch.website}, ${launch.launched_at})
      on conflict (key) do update set
        launched_at = least(products.launched_at, excluded.launched_at),
        tagline = coalesce(products.tagline, excluded.tagline)
      returning id, (xmax = 0) as inserted
    `;
    if (product.inserted) newProducts++;
    await sql`update launches set product_id = ${product.id} where id = ${launch.id}`;
    linked++;
  }
  return { linked, newProducts, ...pruned };
}

/**
 * Re-checks linked and skipped launches against the current rules:
 * - launches that are now skipped get unlinked and marked;
 * - linked launches whose website no longer maps to their product's key (a repo replaced by its
 *   homepage) are unlinked, so the next step attaches them to the right product;
 * - launches the rules no longer skip are released, to be linked again.
 * Products left without launches are deleted, contacts included, unless someone set a status or notes.
 */
async function pruneLaunches(): Promise<{ skipped: number; released: number; moved: number; removedProducts: number }> {
  const rows = await sql<
    { id: string; website: string; product_id: string | null; product_key: string | null; skip_reason: string | null }[]
  >`
    select l.id, l.website, l.product_id, p.key as product_key, l.skip_reason
    from launches l
    left join products p on p.id = l.product_id
    where l.website is not null and (l.product_id is not null or l.skip_reason is not null)
  `;

  const skip: { id: string; reason: string }[] = [];
  const release: string[] = [];
  const move: string[] = [];
  const affected = new Set<string>();
  for (const row of rows) {
    const reason = skipReason(row.website);
    if (reason) {
      if (reason === row.skip_reason && row.product_id === null) continue;
      skip.push({ id: row.id, reason });
    } else {
      if (row.skip_reason) release.push(row.id);
      if (row.product_id === null || productKey(row.website).key === row.product_key) continue;
      move.push(row.id);
    }
    if (row.product_id !== null) affected.add(row.product_id);
  }

  if (skip.length > 0) {
    await sql`
      update launches set skip_reason = v.reason, product_id = null
      from unnest(${sql.array(skip.map((s) => s.id))}::bigint[], ${sql.array(skip.map((s) => s.reason))}::text[])
        as v(id, reason)
      where launches.id = v.id
    `;
  }
  if (release.length > 0) {
    await sql`update launches set skip_reason = null where id = any(${sql.array(release)}::bigint[])`;
  }
  if (move.length > 0) {
    await sql`update launches set product_id = null where id = any(${sql.array(move)}::bigint[])`;
  }
  const removed =
    affected.size > 0
      ? await sql`
          delete from products p
          where p.id = any(${sql.array([...affected])}::bigint[])
            and p.status = 'new' and p.notes is null
            and not exists (select 1 from launches l where l.product_id = p.id)
          returning p.id
        `
      : [];
  return { skipped: skip.length, released: release.length, moved: move.length, removedProducts: removed.length };
}

/** Records a job run so the UI can show when data was last refreshed. */
export async function recordRun<T extends object>(job: string, fn: () => Promise<T>): Promise<T> {
  const [run] = await sql<{ id: number }[]>`insert into runs (job) values (${job}) returning id`;
  try {
    const stats = await fn();
    await sql`update runs set finished_at = now(), stats = ${sql.json(stats as postgres.JSONValue)} where id = ${run.id}`;
    return stats;
  } catch (err) {
    await sql`update runs set finished_at = now(), error = ${String(err)} where id = ${run.id}`;
    throw err;
  }
}
