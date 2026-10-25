import * as cheerio from "cheerio";
import { sql } from "@/lib/db";
import { fetchJson, sleep } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { cleanWebsite, skipReason } from "@/lib/urls";

const ALGOLIA = "https://hn.algolia.com/api/v1";

/** Job boards, applicant trackers, email providers and news sites: not the company's own site. Keys omit "www.". */
const NOT_COMPANY_SITES = [
  // Applicant tracking systems and job boards
  "lever.co", "greenhouse.io", "grnh.se", "ashbyhq.com", "workable.com", "bamboohr.com", "smartrecruiters.com",
  "recruitee.com", "breezy.hr", "jobvite.com", "icims.com", "myworkdayjobs.com", "myworkdaysite.com",
  "workday.com", "wellfound.com", "angel.co", "angellist.com", "workatastartup.com", "rippling.com",
  "rippling-ats.com", "teamtailor.com", "personio.de", "personio.com", "join.com", "homerun.co", "jazzhr.com",
  "applytojob.com", "recruiterbox.com", "gem.com", "polymer.co", "pinpointhq.com", "comeet.com", "comeet.co",
  "freshteam.com", "zohorecruit.com", "dover.com", "dover.io", "trinethire.com", "otta.com",
  "welcometothejungle.com", "builtin.com", "indeed.com", "glassdoor.com", "levels.fyi", "keyvalues.com",
  "startup.jobs", "remoteok.com", "remoteok.io", "weworkremotely.com", "hnhiring.com", "hiring.cafe",
  "ycombinator.com", "careers-page.com", "hire.trakstar.com", "paylocity.com",
  "ultipro.com", "taleo.net", "successfactors.com", "oraclecloud.com", "adp.com", "applicantpro.com",
  "jobscore.com", "catsone.com", "theresumator.com", "resumatorapi.com", "hirebridge.com", "manatal.com",
  "factorialhr.com", "kenjo.io", "hibob.com", "deel.com",
  "remote.com", "oysterhr.com", "crunchbase.com", "pitchbook.com",
  // Free email providers, from a contact address
  "gmail.com", "googlemail.com", "yahoo.com", "hotmail.com", "outlook.com", "live.com", "msn.com", "aol.com",
  "protonmail.com", "proton.me", "pm.me", "icloud.com", "me.com", "mail.com", "gmx.com", "gmx.de", "gmx.net",
  "yandex.com", "yandex.ru", "tutanota.com", "qq.com", "163.com",
  // News
  "techcrunch.com", "bloomberg.com", "forbes.com", "nytimes.com", "wsj.com", "reuters.com",
  "businessinsider.com", "theverge.com", "wired.com", "cnbc.com", "ft.com", "venturebeat.com", "axios.com",
  "prnewswire.com", "businesswire.com", "globenewswire.com",
];
const notCompany = new Set(NOT_COMPANY_SITES);

type Comment = {
  id: number;
  author: string | null;
  text: string | null;
  created_at_i: number;
  children?: Comment[];
};

/** Second-level labels under country codes: "acme.co.uk" is the company, not "co.uk". */
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "ac", "gov", "edu", "ltd", "plc", "or", "ne"]);

/** Endings a domain written out in plain text must have, so "Albert.We are" or "care.this" isn't read as one. */
const WRITTEN_TLDS = new Set([
  "com", "io", "ai", "co", "dev", "app", "org", "net", "xyz", "tech", "so", "sh", "me", "us", "uk", "de", "fr",
  "eu", "nl", "se", "no", "dk", "fi", "ch", "at", "be", "es", "it", "pt", "pl", "cz", "ie", "ca", "au", "nz",
  "in", "sg", "jp", "il", "br", "mx", "inc", "health", "bio", "energy", "finance", "money", "cloud", "run",
  "build", "studio", "systems", "technology", "tools", "work", "works", "space", "world", "labs", "global",
  "fm", "tv", "gg", "to", "is", "ly", "vc", "page", "site", "one", "pro", "ventures", "capital", "security",
  "network", "agency", "software", "digital", "media", "engineering", "solutions", "company", "group",
  "foundation", "education", "school",
]);

/** First words of headers that start with the job instead of the company ("Role: Designer | ..."). */
const NOT_NAMES = new Set(["role", "roles", "position", "positions", "title", "location", "company", "hiring", "job", "jobs", "we", "remote", "onsite", "about"]);

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "Acme (YC S20) | Senior Engineer | Remote" → "Acme". */
export function companyName(header: string): string | null {
  const first = header.split(/\s*[|•·]\s*|\s+[-–—]\s+|\s*:\s+/)[0] ?? "";
  const name = first
    .replace(/\([^)]*\)|\[[^\]]*\]/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (NOT_NAMES.has(name.toLowerCase())) return null;
  return name.length >= 2 && name.length <= 60 ? name : null;
}

/** The company's own site for a link in the post: its registrable domain's home page. Null for other sites. */
function companySite(href: string): string | null {
  const link = cleanWebsite(href);
  if (!link || skipReason(link)) return null;
  const labels = new URL(link).hostname.replace(/\.$/, "").replace(/^www\./, "").split(".");
  for (let i = 0; i < labels.length - 1; i++) {
    if (notCompany.has(labels.slice(i).join("."))) return null;
  }
  // Government, military and university sites belong to a client or a reference, not a startup.
  if (labels.some((label, i) => i > 0 && ["gov", "mil", "edu"].includes(label))) return null;
  // "jobs.acme.com" and "treasury.acme.com" are acme.com.
  const keep = labels.length > 2 && SECOND_LEVEL.has(labels[labels.length - 2]) && labels.at(-1)!.length === 2 ? 3 : 2;
  const site = `https://${labels.slice(-keep).join(".")}`;
  // A shared platform's home page ("github.com", "bit.ly" written out in the text) isn't the company's either.
  return skipReason(`${site}/x`) ? null : site;
}

/**
 * How the post spells the name the domain is made of: "Pariveda Solutions" for parivedasolutions.com in
 * "Houston, TX - Lead Developer ... Pariveda Solutions is hiring", "Brilliant.org" for brilliant.org.
 * With `partial`, also most of the name from its start: "Checkly" for checklyhq.com.
 */
function nameIn(text: string, site: string, partial: boolean): string | null {
  const host = new URL(site).hostname;
  const labels = host.split(".").slice(0, -1).filter((label) => !SECOND_LEVEL.has(label)).map(normalize);
  const exact = new Set([...labels, normalize(host)]);
  const words = text
    .split(/\s+/)
    .slice(0, 80)
    .map((w) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, ""))
    .filter(Boolean);
  const windows: string[] = [];
  for (let i = 0; i < words.length; i++) {
    for (let n = 1; n <= 4 && i + n <= words.length; n++) {
      windows.push(words.slice(i, i + n).join(" "));
    }
  }
  return (
    windows.find((w) => normalize(w).length >= 3 && exact.has(normalize(w))) ??
    (partial
      ? windows.find((w) => {
          const word = normalize(w);
          return word.length >= 4 && labels.some((label) => label.startsWith(word) && word.length * 2 >= label.length);
        })
      : undefined) ??
    null
  );
}

/** Domains written out in plain text ("Baton (baton.io)", "jobs@acme.com"), as URLs. */
function writtenDomains(text: string): string[] {
  return [...text.matchAll(/(?<![\w.-])((?:[A-Za-z0-9-]+\.)+([a-z]{2,24}))(?![\w-])/g)]
    .filter((m) => WRITTEN_TLDS.has(m[2]))
    // "name-at-acme.com" is an address spelled out against spam.
    .map((m) => `https://${m[1].replace(/^.*-at-/i, "")}`);
}

/** The site's domain names the company: "acme.com", "getacme.io" or "acmehq.com" for "Acme". */
function namesCompany(site: string, name: string): boolean {
  const word = normalize(name);
  if (word.length < 3) return false;
  const labels = new URL(site).hostname.split(".").slice(0, -1).map(normalize);
  return labels.some(
    (label) => label === word || (word.length >= 4 && label.includes(word)) || (label.length >= 5 && word.includes(label)),
  );
}

/** One top-level comment of a "Who is hiring?" thread, as a launch of the company it's for. */
export function parseComment(comment: Comment, threadId: number): LaunchInput | null {
  if (!comment.text) return null;
  // Keep paragraphs apart so "acme.com<p>We" doesn't read as "acme.comWe".
  const $ = cheerio.load(comment.text.replace(/<p>/gi, " <p>"));
  const header = cheerio.load(comment.text.split(/<p>/i)[0]).text().replace(/\s+/g, " ").trim();
  const firstField = companyName(header);

  const sites = [...$("a[href]").toArray().map((a) => $(a).attr("href") ?? ""), ...writtenDomains($.root().text())]
    .map(companySite)
    .filter((site) => site !== null);
  // Without a domain that names the company, trust one only where the header gives it as the company's:
  // next to the name ("Snout https://snout.com | ..."), or as a field of its own ("... | acme.com | ...").
  const [first, ...fields] = header.split("|").map((f) => f.trim());
  const headerSites = [
    ...(first.match(/https?:\/\/\S+/g) ?? []),
    ...writtenDomains(first),
    ...fields.filter((f) => /^(https?:\/\/\S+|(?:[\w-]+\.)+[a-z]{2,24}\/?)$/.test(f)).map((f) => (f.includes("://") ? f : `https://${f}`)),
  ]
    .map(companySite)
    .filter((site) => site !== null);
  // Usually the header starts with the company ("Acme | Engineer | Remote"); older posts often start with
  // the city or the role and name the company further on ("Houston, TX - Developer ... Acme is hiring").
  const intro = $.root().text().replace(/\s+/g, " ");
  const website =
    (firstField ? sites.find((site) => namesCompany(site, firstField)) : undefined) ??
    sites.find((site) => nameIn(intro, site, false)) ??
    (firstField ? headerSites[0] : undefined);
  const name = website ? (nameIn(intro, website, true) ?? firstField) : null;
  if (!website || !name) return null;

  return {
    source: "hnhiring",
    externalId: String(comment.id),
    name,
    url: `https://news.ycombinator.com/item?id=${comment.id}`,
    website,
    author: comment.author,
    launchedAt: new Date(comment.created_at_i * 1000),
    raw: { thread: threadId, header: header.slice(0, 500) },
  };
}

/**
 * Companies from the monthly "Ask HN: Who is hiring?" threads of the last `months` months. Each top-level
 * comment is one company's post; each post is a launch, so a company's first post becomes its product's
 * first-seen date. Threads already imported are skipped once they're over 45 days old (comments stop
 * coming in by then), so a long backfill can be stopped and resumed.
 */
export async function collectHNHiring(opts: { months?: number } = {}, log = console.log) {
  const months = opts.months ?? 2;
  const since = Math.floor(Date.now() / 1000) - Math.round(months * 30.5 * 86_400);
  const { hits } = await fetchJson<{ hits: { objectID: string; title: string; created_at_i: number }[] }>(
    `${ALGOLIA}/search_by_date?tags=story,author_whoishiring&hitsPerPage=1000&numericFilters=${encodeURIComponent(`created_at_i>${since}`)}`,
  );
  const threads = hits.filter((h) => /^ask hn: who is hiring\?/i.test(h.title));
  const done = new Set(
    (
      await sql<{ thread: string }[]>`
        select distinct raw->>'thread' as thread from launches where source = 'hnhiring'
      `
    ).map((r) => r.thread),
  );
  const fresh = Math.floor(Date.now() / 1000) - 45 * 86_400;
  const todo = threads.filter((t) => t.created_at_i > fresh || !done.has(t.objectID));
  log(`${threads.length} "Who is hiring?" threads in the last ${months} months, ${todo.length} to read`);

  let posts = 0;
  let withSite = 0;
  let newPosts = 0;
  for (const [i, thread] of todo.entries()) {
    try {
      const item = await fetchJson<Comment>(`${ALGOLIA}/items/${thread.objectID}`, { timeoutMs: 120_000 });
      const comments = item.children ?? [];
      const launches = comments
        .map((c) => parseComment(c, Number(thread.objectID)))
        .filter((l) => l !== null);
      const saved = await saveLaunches(launches);
      posts += comments.length;
      withSite += launches.length;
      newPosts += saved.inserted;
    } catch (err) {
      log(`  thread ${thread.objectID} (${thread.title}) failed: ${String(err)}`);
    }
    if ((i + 1) % 12 === 0) log(`  ${i + 1}/${todo.length} threads, ${newPosts} new posts`);
    await sleep(1_000);
  }
  return { threads: threads.length, read: todo.length, posts, withSite, newPosts };
}
