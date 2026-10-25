import { parseArgs } from "node:util";
import { collectAntler } from "@/collectors/antler";
import { backfillFromArchive } from "@/collectors/archive";
import { collectDevHunt } from "@/collectors/devhunt";
import { collectFazier } from "@/collectors/fazier";
import { collectHNHiring } from "@/collectors/hnhiring";
import { collectFeeds, resolveWebsites } from "@/collectors/producthunt";
import { collectShowHN } from "@/collectors/showhn";
import { collectTinyLaunch } from "@/collectors/tinylaunch";
import { collectYC } from "@/collectors/yc";
import { enrichProducts, fillProfiles } from "@/enrich/run";
import { sql } from "@/lib/db";
import { sleep } from "@/lib/http";
import { linkLaunches, recordRun } from "@/lib/store";
import { createDueFollowups } from "@/mail/followups";
import { runMailLoop } from "@/mail/loop";
import { listMailboxes, testMailbox } from "@/mail/mailboxes";
import { closeImapPool } from "@/mail/pool";
import { sendDue } from "@/mail/send";
import { syncAll } from "@/mail/sync";
import { scoreProducts } from "@/scoring";

const USAGE = `Usage: npm run prlc -- <command> [options]

  collect   Read live sources, resolve Product Hunt links, link products
              --only ph,showhn,yc,hnhiring,tinylaunch,fazier,devhunt,antler
                                    sources to read (default: all)
              --days 90             how far back to read Show HN
              --months 2            how far back to read HN "Who is hiring?" threads (all: --months 200)
              --pages 200           new Fazier and DevHunt pages to read per source this run
  backfill  Import past Product Hunt launches from archive.org (links resolve later, via resolve/worker)
              --from 2024           earliest capture year (or YYYYMMDD)
              --limit N             captures to import this run
  resolve   Resolve pending Product Hunt links   --limit 500
  enrich    Find contacts, logo and description for unchecked products  --limit 500 --concurrency 6
              --retry-missing       instead, re-check products still without an email (once per crawl version)
              --profiles            instead, only read logo and description for products checked before
  worker    Keep everything moving: collect every --every hours (default 6),
            and in between resolve links, find contacts and rescore in small batches.
            Also runs the mail loop below.
  score     Recompute every product's priority score (scripts/score-products.ts prints a calibration report)
  mail sync       Read connected inboxes: replies, out-of-office, "no thanks", bounces
  mail followups  Draft the follow-ups that are due (they wait for approval in /mail)
  mail send       Send approved emails that are due (one per mailbox; the loop paces the rest)
  mail run        Only the mail loop: send approved emails every minute, sync inboxes every 5 minutes
  mail test       Log in to every connected mailbox (SMTP + IMAP)
  stats     Print row counts`;

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    only: { type: "string" },
    days: { type: "string", default: "90" },
    months: { type: "string", default: "2" },
    pages: { type: "string", default: "200" },
    from: { type: "string", default: "2024" },
    limit: { type: "string" },
    concurrency: { type: "string", default: "6" },
    every: { type: "string", default: "6" },
    "retry-missing": { type: "boolean", default: false },
    profiles: { type: "boolean", default: false },
  },
});

const command = positionals[0];
const limit = values.limit ? Number(values.limit) : undefined;

async function collectSources() {
  const only = new Set((values.only ?? "ph,showhn,yc,hnhiring,tinylaunch,fazier,devhunt,antler").split(","));
  const pages = Number(values.pages);
  if (only.has("ph")) console.log("producthunt", await recordRun("producthunt", () => collectFeeds()));
  if (only.has("showhn")) console.log("showhn", await recordRun("showhn", () => collectShowHN(Number(values.days))));
  if (only.has("yc")) console.log("yc", await recordRun("yc", () => collectYC()));
  if (only.has("hnhiring")) {
    console.log("hnhiring", await recordRun("hnhiring", () => collectHNHiring({ months: Number(values.months) })));
  }
  if (only.has("tinylaunch")) console.log("tinylaunch", await recordRun("tinylaunch", () => collectTinyLaunch()));
  if (only.has("fazier")) console.log("fazier", await recordRun("fazier", () => collectFazier({ limit: pages })));
  if (only.has("devhunt")) console.log("devhunt", await recordRun("devhunt", () => collectDevHunt({ limit: pages })));
  if (only.has("antler")) console.log("antler", await recordRun("antler", () => collectAntler()));
  console.log("link", await linkLaunches());
}

async function resolveAndLink(max: number) {
  const resolved = await recordRun("resolve", () => resolveWebsites(max));
  console.log("resolve", resolved);
  console.log("link", await linkLaunches());
  return resolved;
}

async function backfill() {
  console.log("archive", await recordRun("archive", () => backfillFromArchive({ from: values.from!, limit })));
  console.log("link", await linkLaunches());
}

async function enrich(max = limit ?? 500, retryMissing = false) {
  const result = await recordRun(retryMissing ? "enrich-retry" : "enrich", () =>
    enrichProducts({ limit: max, concurrency: Number(values.concurrency), retryMissing }),
  );
  console.log("enrich", result);
  return result;
}

async function profiles() {
  const result = await recordRun("profiles", () =>
    fillProfiles({ limit: limit ?? 500, concurrency: Number(values.concurrency) }),
  );
  console.log("profiles", result);
}

async function worker() {
  const every = Number(values.every) * 3_600_000;
  let nextCollect = 0;
  // Mail runs beside collect/enrich on its own clock, so an approved email never waits behind a long crawl.
  void runMailLoop();
  for (;;) {
    try {
      if (Date.now() >= nextCollect) {
        nextCollect = Date.now() + every;
        await collectSources();
      }
      // Small batches, newest first, so fresh launches never wait behind the archive.
      const resolved = await resolveAndLink(300);
      const enriched = await enrich(500);
      console.log("score", await scoreProducts({ onlyChanged: true }));
      await stats();
      const idle = resolved.pending === 0 && enriched.checked - enriched.deferred === 0;
      if (idle) {
        console.log(`nothing pending, next collect at ${new Date(nextCollect).toLocaleString()}`);
        await sleep(Math.max(0, nextCollect - Date.now()));
      }
    } catch (err) {
      console.error("worker step failed:", err);
      await sleep(60_000);
    }
  }
}

async function mail(sub: string | undefined) {
  switch (sub) {
    case "sync":
      return console.log("sync", await syncAll());
    case "followups":
      return console.log("followups", await createDueFollowups());
    case "send":
      return console.log("send", await sendDue());
    case "run":
      return runMailLoop();
    case "test":
      for (const mb of await listMailboxes()) {
        const { smtp, imap } = await testMailbox(mb.id);
        console.log(mb.from_email, { smtp: smtp ?? "ok", imap: imap ?? "ok" });
      }
      return;
    default:
      console.log(USAGE);
      process.exitCode = 1;
  }
}

async function stats() {
  const [counts] = await sql`
    select
      (select count(*)::int from products) as products,
      (select count(*)::int from products where contacts_checked_at is not null) as checked,
      (select count(distinct product_id)::int from contacts where kind = 'email') as with_email,
      (select count(*)::int from launches
        where source = 'producthunt' and website is null and resolve_error is null) as unresolved_links
  `;
  const bySource = await sql`
    select source, count(*)::int as launches, count(product_id)::int as linked
    from launches group by source order by source
  `;
  console.log(counts);
  console.table(bySource);
}

async function main() {
  switch (command) {
    case "collect":
      await collectSources();
      await resolveAndLink(limit ?? 500);
      return;
    case "backfill":
      return backfill();
    case "resolve":
      return resolveAndLink(limit ?? 500);
    case "enrich":
      return values.profiles ? profiles() : enrich(limit, values["retry-missing"]);
    case "worker":
      return worker();
    case "mail":
      return mail(positionals[1]);
    case "score":
      console.log("score", await scoreProducts({ log: console.log }));
      return;
    case "stats":
      return stats();
    default:
      console.log(USAGE);
      process.exitCode = command ? 1 : 0;
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  // Outreach sends file a copy in Sent over a pooled IMAP connection; close it so one-shot commands exit.
  .finally(() => Promise.all([sql.end(), closeImapPool()]));
