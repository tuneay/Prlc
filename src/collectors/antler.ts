import * as cheerio from "cheerio";
import { fetchText, sleep } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";
import { withScheme } from "./pagedata";

const PORTFOLIO = "https://www.antler.co/portfolio";

/** antler.co's robots.txt asks for 10 seconds between requests. */
const CRAWL_DELAY_MS = 10_000;

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Company cards on one portfolio page, and the next page's URL. */
function parsePage(html: string, pageUrl: string): { companies: LaunchInput[]; next: string | null } {
  const $ = cheerio.load(html);
  const companies: LaunchInput[] = [];
  $(".portco_card").each((_, el) => {
    const card = $(el);
    const name = card.find('[fs-cmsfilter-field="name"]').first().text().trim();
    if (!name) return;
    const tag = (field: string) => card.find(`.tag_small_wrap[fs-cmsfilter-field="${field}"]`).first().text().trim() || null;
    const location =
      card
        .find(".tag_small_wrap")
        .filter((_, t) => !["sector", "year"].includes($(t).attr("fs-cmsfilter-field") ?? ""))
        .first()
        .text()
        .trim() || null;
    const sector = tag("sector");
    const year = Number(tag("year")) || null;
    companies.push({
      source: "antler",
      externalId: slug(name),
      name,
      tagline: card.find('[fs-cmsfilter-field="description"]').first().text().trim() || null,
      url: PORTFOLIO,
      website: withScheme(card.find("a.clickable_link").attr("href")),
      categories: [sector, location].filter((c) => c !== null),
      // Antler only gives the year it backed the company; a made-up date would read as a launch day.
      launchedAt: null,
      raw: { year, location, sector },
    });
  });
  const href = $("a.w-pagination-next").attr("href");
  return { companies, next: href ? new URL(href, pageUrl).toString() : null };
}

/** Companies in the Antler portfolio (~23 pages of ~50 cards). */
export async function collectAntler(log = console.log) {
  const companies: LaunchInput[] = [];
  let pages = 0;
  for (let url: string | null = PORTFOLIO; url; ) {
    const page = await fetchText(url, { timeoutMs: 60_000, maxBytes: 10_000_000 });
    if (page.status !== 200) throw new Error(`HTTP ${page.status} for ${url}`);
    const parsed = parsePage(page.text, url);
    companies.push(...parsed.companies);
    pages++;
    url = parsed.companies.length > 0 ? parsed.next : null;
    if (url) await sleep(CRAWL_DELAY_MS);
  }
  log(`${companies.length} Antler companies on ${pages} pages`);
  const saved = await saveLaunches(companies);
  return { pages, companies: saved.total, newCompanies: saved.inserted };
}
