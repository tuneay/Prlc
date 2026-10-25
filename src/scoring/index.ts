// Fills products.priority_score (0–100, higher = write sooner) and products.priority_reasons (short Turkish
// phrases the panel shows). One set-based query gathers each product's signals, formula.ts turns them into a
// score, and only rows whose score or reasons changed are written back. Safe to run after every worker cycle.
import { sql } from "@/lib/db";
import { scoreProduct, type ProductFeatures } from "./formula";

export { scoreProduct, launchFreshness, WEIGHTS, type ProductFeatures, type ScoreResult } from "./formula";
export { pickEmail, rankEmail, type RankedEmail } from "./email";

export type ScoreOptions = {
  /** Score at most this many products (the never-scored and most recently launched first). */
  limit?: number;
  /**
   * Only products whose data changed since the last run (new launches, contacts, outreach, suppressions,
   * edits), plus everything launched in the last 120 days, whose recency moves day by day. Falls back to
   * a full run when the last full run is more than a day old, so slow drift is never missed for long.
   */
  onlyChanged?: boolean;
  /** Compute without writing. */
  dryRun?: boolean;
  log?: (line: string) => void;
};

export type ScoreStats = { scored: number; changed: number; full: boolean; ms: number };

// Hiring-post wording that marks a large or late-stage company, and wording that marks an early one.
const LATE_STAGE = String.raw`series [b-h]\M|\m(nasdaq|nyse|publicly traded|public company|fortune 500)\M|\m\d{3,}[,+]? ?(employees|people|engineers)\M`;
const EARLY_STAGE = String.raw`\m(pre-?seed|seed[- ](stage|round|funded|backed)|seed\M)|founding (engineer|team|member|designer|developer)|first (engineering )?hire|employee #`;
// "Show HN: I built…", "I made…": one maker.
const SOLO = String.raw`^show hn:.*\m(i|i've|i have)\s+(just\s+)?(built|made|created|wrote|coded|developed|launched)\M`;

type Row = ProductFeatures & {
  id: string;
  /** contact_email of outreach rows, scored like the crawled emails. */
  outreachEmails: ProductFeatures["emails"];
  priorityScore: number | null;
  priorityReasons: string[];
  dbNow: Date;
};

async function lastRun(): Promise<{ startedAt: Date; lastFull: Date | null } | null> {
  const [row] = await sql<{ started_at: Date; last_full: Date | null }[]>`
    select max(started_at) as started_at,
      max(started_at) filter (where (stats->>'full')::boolean) as last_full
    from runs
    where job = 'score' and finished_at is not null and error is null
  `;
  return row?.started_at ? { startedAt: row.started_at, lastFull: row.last_full } : null;
}

export async function scoreProducts(opts: ScoreOptions = {}): Promise<ScoreStats> {
  const log = opts.log ?? (() => {});
  const started = Date.now();
  const previous = opts.onlyChanged ? await lastRun() : null;
  const changedOnly = !!previous?.lastFull && Date.now() - previous.lastFull.getTime() < 24 * 3600_000;
  const since = previous?.startedAt ?? new Date(0);

  const [run] = opts.dryRun
    ? [null]
    : await sql<{ id: string }[]>`insert into runs (job) values ('score') returning id`;

  try {
    const rows = await sql<Row[]>`
      with
      lnk as (
        select * from launches where product_id is not null
      ),
      pct as (
        select product_id, source, percent_rank() over (partition by source order by score) as pct
        from lnk
        where score is not null and source in ('showhn', 'tinylaunch', 'fazier', 'devhunt')
      ),
      tr as (
        select product_id, max(pct) as best_pct, (array_agg(source order by pct desc))[1] as best_source
        from pct group by product_id
      ),
      l as (
        select product_id,
          array_agg(distinct source) as sources,
          max(launched_at) filter (where source in ('producthunt', 'showhn', 'tinylaunch', 'fazier', 'devhunt')
            and launched_at <= now()) as last_launch,
          min(launched_at) filter (where source in ('producthunt', 'showhn', 'tinylaunch', 'fazier', 'devhunt')
            and launched_at > now() and launched_at < now() + interval '60 days') as next_launch,
          max(launched_at) filter (where source = 'yc' and launched_at <= now()) as yc_launch,
          max(raw->>'batch') filter (where source = 'yc') as yc_batch,
          max(case when raw->>'teamSize' ~ '^-?\d+$' then (raw->>'teamSize')::int end) filter (where source = 'yc') as yc_team,
          max(raw->>'stage') filter (where source = 'yc') as yc_stage,
          max(case when raw->>'year' ~ '^\d{4}$' then (raw->>'year')::int end) filter (where source = 'antler') as antler_year,
          max(launched_at) filter (where source = 'hnhiring' and launched_at <= now()) as last_hiring,
          count(distinct raw->>'thread') filter (where source = 'hnhiring')::int as hiring_posts,
          coalesce(bool_or(source = 'hnhiring' and raw->>'header' ~* ${LATE_STAGE}), false) as late_stage,
          coalesce(bool_or(source = 'hnhiring' and raw->>'header' ~* ${EARLY_STAGE}), false) as early_stage,
          min(launched_at) filter (where launched_at <= now()) as first_seen,
          max(score) filter (where source = 'showhn') as hn_points,
          coalesce(bool_or(source = 'showhn' and raw->>'title' ~* ${SOLO}), false) as solo,
          coalesce(bool_or(source = 'fazier' and raw->>'pricing' in ('Paid', 'Freemium')), false) as paid,
          count(*) filter (where (source = 'tinylaunch' and coalesce(raw->>'makerX', '') <> '')
            or (source = 'fazier' and coalesce(raw->>'x', '') <> '')
            or (source = 'devhunt' and coalesce(raw->'maker'->>'social', '') <> ''))::int as maker_socials
        from lnk group by product_id
      ),
      c as (
        select product_id,
          coalesce(json_agg(json_build_object('email', value, 'foundOn', found_on)) filter (where kind = 'email'), '[]') as emails,
          coalesce(array_agg(distinct kind) filter (where kind <> 'email'), '{}') as social_kinds
        from contacts group by product_id
      ),
      o as (
        select product_id, array_agg(distinct status) as statuses,
          array_agg(distinct lower(contact_email)) filter (where contact_email is not null) as emails
        from outreach group by product_id
      ),
      sup as (
        select x.product_id, array_agg(distinct x.email) as emails
        from (
          select product_id, lower(value) as email from contacts where kind = 'email'
          union all
          select product_id, lower(contact_email) from outreach where contact_email is not null
        ) x
        join suppressions s on s.email = x.email
        group by x.product_id
      )
      select p.id, p.key, p.status,
        p.contacts_checked_at is not null as checked,
        p.contacts_error as "contactsError",
        p.logo_url is not null as "hasLogo",
        p.description is not null as "hasDescription",
        p.has_pricing as "hasPricing",
        coalesce(l.sources, '{}') as sources,
        extract(epoch from now() - l.last_launch) / 86400 as "daysSinceLaunch",
        extract(epoch from l.next_launch - now()) / 86400 as "daysToLaunch",
        extract(epoch from now() - l.yc_launch) / 86400 as "daysSinceYc",
        l.yc_batch as "ycBatch", l.yc_team as "ycTeamSize", l.yc_stage as "ycStage", l.antler_year as "antlerYear",
        extract(epoch from now() - l.last_hiring) / 86400 as "daysSinceHiring",
        coalesce(l.hiring_posts, 0) as "hiringPosts",
        coalesce(l.late_stage, false) as "lateStage",
        coalesce(l.early_stage, false) as "earlyStage",
        extract(year from coalesce(l.first_seen, p.launched_at))::int as "firstSeenYear",
        l.hn_points as "hnPoints",
        tr.best_pct as "bestPct", tr.best_source as "bestSource",
        coalesce(l.solo, false) as solo, coalesce(l.paid, false) as paid,
        coalesce(l.maker_socials, 0) as "makerSocials",
        coalesce(c.emails, '[]') as emails,
        coalesce(c.social_kinds, '{}') as "socialKinds",
        coalesce(o.statuses, '{}') as "outreachStatuses",
        coalesce(sup.emails, '{}') as suppressed,
        coalesce((select json_agg(json_build_object('email', e, 'foundOn', null)) from unnest(o.emails) e), '[]') as "outreachEmails",
        p.priority_score as "priorityScore",
        p.priority_reasons as "priorityReasons",
        now() as "dbNow"
      from products p
      left join l on l.product_id = p.id
      left join tr on tr.product_id = p.id
      left join c on c.product_id = p.id
      left join o on o.product_id = p.id
      left join sup on sup.product_id = p.id
      ${
        changedOnly
          ? sql`where p.priority_score is null
              or p.updated_at > ${since}
              or l.last_launch > now() - interval '120 days'
              or l.next_launch is not null
              or exists (select 1 from launches x where x.product_id = p.id and x.created_at > ${since})
              or exists (select 1 from contacts x where x.product_id = p.id and x.created_at > ${since})
              or exists (select 1 from outreach x where x.product_id = p.id and x.updated_at > ${since})
              or exists (select 1 from suppressions s where s.created_at > ${since}
                and (s.email in (select lower(value) from contacts x where x.product_id = p.id and x.kind = 'email')
                  or s.email in (select lower(contact_email) from outreach x where x.product_id = p.id)))`
          : sql``
      }
      order by p.priority_score is null desc, l.last_launch desc nulls last, p.id
      ${opts.limit !== undefined ? sql`limit ${opts.limit}` : sql``}
    `;
    log(`scoring ${rows.length} products${changedOnly ? " (changed since last run)" : ""}`);

    const updates: { id: string; score: number; reasons: string[] }[] = [];
    for (const row of rows) {
      const now = row.dbNow;
      const features: ProductFeatures = {
        ...row,
        daysSinceLaunch: num(row.daysSinceLaunch),
        daysToLaunch: num(row.daysToLaunch),
        daysSinceYc: num(row.daysSinceYc),
        daysSinceHiring: num(row.daysSinceHiring),
        bestPct: num(row.bestPct),
        emails: [...row.emails, ...row.outreachEmails],
      };
      const { score, reasons } = scoreProduct(features, now);
      if (row.priorityScore !== score || !sameReasons(row.priorityReasons, reasons)) {
        updates.push({ id: row.id, score, reasons });
      }
    }

    if (!opts.dryRun) {
      for (let i = 0; i < updates.length; i += 5000) {
        const batch = updates.slice(i, i + 5000);
        await sql`
          update products p set priority_score = v.score, priority_reasons = v.reasons
          from jsonb_to_recordset(${sql.json(batch)}) as v(id bigint, score real, reasons text[])
          where p.id = v.id
            and (p.priority_score is distinct from v.score or p.priority_reasons is distinct from v.reasons)
        `;
      }
    }

    // Only an unlimited run over every product resets the clock for the daily full refresh.
    const full = !changedOnly && opts.limit === undefined;
    const stats: ScoreStats = { scored: rows.length, changed: updates.length, full, ms: Date.now() - started };
    if (run) await sql`update runs set finished_at = now(), stats = ${sql.json(stats)} where id = ${run.id}`;
    log(`scored ${stats.scored}, changed ${stats.changed} in ${(stats.ms / 1000).toFixed(1)}s`);
    return stats;
  } catch (err) {
    if (run) {
      await sql`update runs set finished_at = now(), error = ${err instanceof Error ? err.message : String(err)} where id = ${run.id}`;
    }
    throw err;
  }
}

/** numeric/real columns can arrive as strings. */
function num(value: number | string | null): number | null {
  return value === null ? null : Number(value);
}

function sameReasons(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((reason, i) => reason === b[i]);
}
