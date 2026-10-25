import * as cheerio from "cheerio";
import { fetchJson, fetchText, RateLimitedError, type FetchedPage } from "@/lib/http";
import { productKey } from "@/lib/urls";
import {
  dedupe,
  deobfuscate,
  extractEmails,
  extractSocials,
  visibleText,
  type ContactKind,
  type FoundContact,
} from "./extract";
import { githubBlocked, githubOwner, githubProfile, githubRepo } from "./github";
import { finishProfile, mergeProfiles, oneLine, readProfile, type SiteProfile } from "./profile";
import { renderPage } from "./render";
import { fetchRobots, sitemapPages } from "./robots";

export type { ContactKind, FoundContact };

/** Bumped when the crawl learns new places to look, so `enrich --retry-missing` checks earlier misses again. */
export const CRAWL_VERSION = 2;

/** Pages most likely to list a contact address, in the order we try them. */
const CONTACT_PAGES = [
  /contact|kontakt|get-in-touch/i,
  /imprint|impressum|mentions-legales|legal-notice/i,
  /about|team|company|our-story|\bstory\b/i,
  /privacy|datenschutz/i,
  /terms|legal|tos/i,
  /support|help/i,
];
const MAX_EXTRA_PAGES = 5;
/** Headless renders per site, home page included. */
const MAX_RENDERS = 2;

/** Providers and authorities that privacy policies, imprints and checkout pages list by address. */
const THIRD_PARTY = new RegExp(
  [
    String.raw`@([a-z0-9-]+\.)*(google|apple|microsoft|amazon|facebook|meta|stripe|paypal|paddle|lemonsqueezy|gumroad|fastspring|polar|github|gitlab|cloudflare|vercel|netlify|lovable|shopify|wix|squarespace|wordpress|mailchimp|hubspot|zendesk|intercom|twitter|linkedin)\.(com|dev|sh|io)$`,
    String.raw`@([a-z0-9-]+\.)*(europa\.eu|ico\.org\.uk|cnil\.fr|inforegulator\.org\.za|dataprotection\.ie|aepd\.es|garanteprivacy\.it|autoriteitpersoonsgegevens\.nl|priv\.gc\.ca)$`,
    String.raw`\.(gov|gouv|gob|govt)(\.[a-z]{2})?$`,
    String.raw`@[^@]*(datenschutz|dataprotection|privacycommission|regulator|ombudsman)`,
  ].join("|"),
  "i",
);

const NO_PROFILE: SiteProfile = { logoUrl: null, description: null };

/** The address belongs to the site's own domain (or a parent/child of it). */
function onSiteDomain(email: string, site: URL): boolean {
  const domain = email.split("@")[1];
  const root = site.hostname.replace(/^www\./, "");
  return domain === root || root.endsWith(`.${domain}`) || domain.endsWith(`.${root}`);
}

function sameSite(url: URL, base: URL): boolean {
  const root = base.hostname.replace(/^www\./, "");
  return url.hostname === root || url.hostname.endsWith(`.${root}`);
}

/** A bot check (Cloudflare "Just a moment...", DataDome, PerimeterX, Vercel) in place of the page. We skip those. */
export function isChallenge(html: string): boolean {
  return (
    /<title>\s*(just a moment|attention required|vercel security checkpoint|access denied)/i.test(html) ||
    /_cf_chl_opt|captcha-delivery\.com|px-captcha/i.test(html)
  );
}

/** Static HTML with next to nothing to read: scripts draw the page in the browser. */
function looksClientRendered(html: string): boolean {
  return /<script/i.test(html) && visibleText(cheerio.load(html)).length < 250;
}

/** A platform URL (github.com, linkedin.com...) rather than a site of the maker's own. */
function isPlatform(url: string): boolean {
  try {
    return productKey(url).platform !== null;
  } catch {
    return true;
  }
}

/** The product's own server answering 429/503 is a failed check, not a reason to come back every batch. */
async function fetchSitePage(url: string, opts: Parameters<typeof fetchText>[1]): Promise<FetchedPage> {
  try {
    return await fetchText(url, opts);
  } catch (err) {
    if (err instanceof RateLimitedError) throw new Error(`HTTP ${err.status}`);
    throw err;
  }
}

/** Contact addresses from /.well-known/security.txt (RFC 9116). */
async function securityTxt(base: URL): Promise<FoundContact[]> {
  const url = new URL("/.well-known/security.txt", base).toString();
  const res = await fetchText(url, { retries: 0, timeoutMs: 8_000, maxBytes: 100_000 }).catch(() => null);
  if (!res || res.status !== 200 || /^\s*</.test(res.text)) return [];
  return [...res.text.matchAll(/^\s*contact:\s*mailto:(\S+)/gim)]
    .flatMap(([, address]) => extractEmails(address))
    .map(({ email }) => ({ kind: "email", value: email, foundOn: url }));
}

/** A pricing page or a checkout link on the home page: the product charges, so its maker runs a business. */
const PRICING_PATH = /\/(pricing|plans?|prices?|preise|tarife?|tarifs|tarifas|precios|precos|prezzi|fiyatlar|fiyatlandirma)(\/|\.html?|$)/i;
const PRICING_TEXT = /^\s*(pricing|plans|plans (&|and) pricing|prices|preise|tarifs|precios|preços|prezzi|fiyatlar|fiyatlandırma)\s*$/i;
const CHECKOUT = /^https?:\/\/(buy\.stripe\.com|checkout\.stripe\.com|([a-z0-9-]+\.)?gumroad\.com\/l\/|[a-z0-9-]+\.lemonsqueezy\.com\/(checkout|buy)|(buy|checkout)\.paddle\.com)/i;

function linksPricing(links: { href: string; text: string }[], base: URL): boolean {
  return links.some((link) => {
    if (CHECKOUT.test(link.href) || PRICING_TEXT.test(link.text)) return true;
    if (!URL.canParse(link.href, base)) return false;
    const url = new URL(link.href, base);
    return sameSite(url, base) && PRICING_PATH.test(url.pathname);
  });
}

export type SiteFindings = { contacts: FoundContact[]; profile: SiteProfile; pricing: boolean };

/**
 * Scans a product site's home page and its likely contact pages, and reads its logo and description.
 * Pages are found through the home page's links, the site root for deep links, then the sitemap.
 * Client-rendered pages are drawn in headless Chrome. robots.txt is honored beyond the home page.
 */
export async function crawlSite(website: string): Promise<SiteFindings> {
  const contacts: FoundContact[] = [];
  const hasEmail = () => contacts.some((c) => c.kind === "email");

  const home = await fetchSitePage(website, { retries: 1 });
  if (home.status >= 400) throw new Error(`HTTP ${home.status}`);
  if (!/html|xml|text\/plain/i.test(home.contentType)) throw new Error(`not html (${home.contentType})`);
  if (isChallenge(home.text)) throw new Error("bot protection");

  const base = new URL(home.url);
  const visited = new Set([base.toString()]);
  let renders = 0;

  /** Fetches a page, drawing it in headless Chrome when the static HTML is an empty shell. */
  const load = async (url: string, page?: FetchedPage): Promise<{ url: string; html: string } | null> => {
    page ??= await fetchSitePage(url, { retries: 0, timeoutMs: 10_000 });
    if (page.status >= 400 || !/html/i.test(page.contentType) || isChallenge(page.text)) return null;
    // A link that redirects off the site (to a booking page, a store...) shows someone else's contacts.
    if (!sameSite(new URL(page.url), base)) return null;
    if (renders < MAX_RENDERS && looksClientRendered(page.text)) {
      renders++;
      const rendered = await renderPage(page.url);
      if (rendered && !isChallenge(rendered.html)) return sameSite(new URL(rendered.url), base) ? rendered : null;
    }
    return { url: page.url, html: page.text };
  };

  /** Records the page's contacts and returns its links. */
  const scan = (html: string, pageUrl: string) => {
    for (const { email, linked } of extractEmails(html)) {
      // Plain-text addresses on other domains are mostly demo data in screenshots and mockups, and linked
      // ones of payment providers or regulators (in checkout and privacy pages) aren't the maker's.
      if (onSiteDomain(email, base) || (linked && !THIRD_PARTY.test(email))) {
        contacts.push({ kind: "email", value: email, foundOn: pageUrl });
      }
    }
    const $ = cheerio.load(html);
    const links = $("a[href]")
      .map((_, el) => ({ href: $(el).attr("href") ?? "", text: $(el).text() }))
      .get();
    for (const s of extractSocials(links.map((l) => l.href))) contacts.push({ ...s, foundOn: pageUrl });
    return links;
  };

  const homePage = (await load(home.url, home)) ?? { url: home.url, html: home.text };
  let profile = readProfile(home.text, home.url);
  if (homePage.html !== home.text) profile = mergeProfiles(profile, readProfile(homePage.html, homePage.url));

  // Same-site pages that may hold an address, with the rank of the CONTACT_PAGES pattern they match.
  const queue = new Map<string, number>();
  const offer = (href: string, rank: number) => {
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      return;
    }
    if (!/^https?:$/.test(url.protocol) || !sameSite(url, base)) return;
    url.hash = "";
    const key = url.toString();
    if (!visited.has(key) && (queue.get(key) ?? Infinity) > rank) queue.set(key, rank);
  };
  const offerLinks = (links: { href: string; text: string }[]) => {
    for (const link of links) {
      if (!URL.canParse(link.href, base)) continue;
      const rank = CONTACT_PAGES.findIndex((re) => re.test(`${new URL(link.href, base).pathname} ${link.text}`));
      if (rank >= 0) offer(link.href, rank);
    }
  };
  const homeLinks = scan(homePage.html, homePage.url);
  let pricing = linksPricing(homeLinks, base);
  offerLinks(homeLinks);

  const robots = await fetchRobots(base);
  let extraPages = 0;

  // A product page deep inside a bigger site: the site's own home page links its contact pages.
  const root = new URL("/", base);
  if (base.pathname !== "/" && robots.allowed(root)) {
    visited.add(root.toString());
    extraPages++;
    const page = await load(root.toString()).catch(() => null);
    if (page) {
      const links = scan(page.html, page.url);
      pricing ||= linksPricing(links, base);
      offerLinks(links);
    }
  }

  // Contact and imprint pages the home page doesn't link are often still in the sitemap.
  if (!hasEmail() && ![...queue.values()].some((rank) => rank <= 1)) {
    for (const loc of await sitemapPages(base, robots)) {
      if (!URL.canParse(loc)) continue;
      const segments = new URL(loc).pathname.split("/").filter(Boolean);
      // "/contact" or "/en/contact", not "/blog/how-to-contact-support".
      if (segments.length === 0 || segments.length > 2) continue;
      const rank = CONTACT_PAGES.findIndex((re) => re.test(segments[segments.length - 1]));
      if (rank >= 0) offer(loc, rank);
    }
  }
  // Nothing linked or listed: try the usual paths anyway.
  if (queue.size === 0) {
    offer("/contact", 0);
    offer("/about", 2);
    offer("/privacy", 3);
  }

  let contactPages = 0;
  for (const [url] of [...queue].sort((a, b) => a[1] - b[1] || a[0].length - b[0].length)) {
    if (extraPages >= MAX_EXTRA_PAGES || (hasEmail() && contactPages >= 2)) break;
    if (visited.has(url) || !robots.allowed(new URL(url))) continue;
    visited.add(url);
    extraPages++;
    contactPages++;
    try {
      const page = await load(url);
      if (page) scan(page.html, page.url);
    } catch (err) {
      if (err instanceof Error && /^HTTP 429|^HTTP 503/.test(err.message)) break;
    }
  }

  if (!hasEmail() && robots.allowed(new URL("/.well-known/security.txt", base))) {
    contacts.push(...(await securityTxt(base)));
  }
  return { contacts: dedupe(contacts), profile: await finishProfile(profile, base.toString()), pricing };
}

/** Emails and links a Hacker News user put in their public profile. */
export async function hnProfile(username: string): Promise<FoundContact[]> {
  const user = await fetchJson<{ about?: string } | null>(
    `https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(username)}.json`,
  );
  const about = user?.about;
  if (!about) return [];
  const foundOn = `https://news.ycombinator.com/user?id=${username}`;
  // A space before each paragraph and line break, or .text() glues "site.com<p>jane@site.com" into one address.
  const $ = cheerio.load(about.replace(/<(p|br)\b/gi, " <$1"));
  // Profiles often write "name [at] domain [dot] com" or "name at domain dot com" to dodge scrapers.
  const contacts: FoundContact[] = extractEmails(`${about} ${deobfuscate($.text())}`).map(({ email }) => ({
    kind: "email",
    value: email,
    foundOn,
  }));
  const hrefs = $("a[href]")
    .map((_, el) => $(el).attr("href") ?? "")
    .get();
  for (const s of extractSocials(hrefs)) contacts.push({ ...s, foundOn });
  return contacts;
}

/** Developer website, icon and description of an App Store app. */
export async function appStoreApp(appId: string): Promise<{ sellerUrl: string | null; profile: SiteProfile } | null> {
  const data = await fetchJson<{
    results: { sellerUrl?: string; artworkUrl512?: string; artworkUrl100?: string; description?: string }[];
  }>(`https://itunes.apple.com/lookup?id=${encodeURIComponent(appId)}`);
  const app = data.results[0];
  if (!app) return null;
  return {
    sellerUrl: app.sellerUrl ?? null,
    profile: {
      logoUrl: app.artworkUrl512 ?? app.artworkUrl100 ?? null,
      description: oneLine(app.description?.split(/\n/)[0]),
    },
  };
}

const squash = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Host labels too common to tie a GitHub account to a site ("app.acme.com" matches on "acme"). */
const GENERIC_LABELS = new Set(["www", "app", "get", "try", "use", "the", "web", "dev", "docs", "blog", "api", "beta", "demo", "home"]);

/** The GitHub owner or repo is named like the site: acme.dev and github.com/acme-hq, or github.com/jane/acme. */
function namedLike(githubUrl: string, site: string): boolean {
  const words = new URL(githubUrl).pathname.split("/").filter(Boolean).map(squash);
  const labels = new URL(site).hostname
    .split(".")
    .slice(0, -1)
    .map(squash)
    .filter((label) => label.length >= 3 && !GENERIC_LABELS.has(label));
  return labels.some((label) =>
    words.some((word) => word === label || (word.length >= 4 && label.includes(word)) || (label.length >= 4 && word.includes(label))),
  );
}

/**
 * The maker's GitHub, when the site links one named like it: README, organization email and profile README,
 * then the API for a personal account's public email (best effort: skipped while its limit is used up).
 */
async function linkedGithub(contacts: FoundContact[], site: string): Promise<FoundContact[]> {
  const link = contacts.find((c) => c.kind === "github" && namedLike(c.value, site));
  if (!link) return [];
  const [owner, repo] = new URL(link.value).pathname.split("/").filter(Boolean);
  const found: FoundContact[] = [];
  try {
    if (repo) found.push(...((await githubRepo(owner, repo))?.contacts ?? []));
    const ownerPage = await githubProfile(owner);
    found.push(...(ownerPage?.contacts ?? []));
    if (ownerPage?.isUser && !found.some((c) => c.kind === "email") && !githubBlocked()) {
      found.push(...(await githubOwner(owner)).contacts);
    }
  } catch {
    // Extra lookup: a GitHub hiccup or rate limit leaves the site's own findings as they are.
  }
  return found;
}

/** Play Store and Chrome Web Store listings: the app icon is og:image, the page's own icons are Google's. */
function storeProfile(page: FetchedPage): SiteProfile {
  const meta = readProfile(page.text, page.url);
  return { logoUrl: meta.ogImage, description: meta.description };
}

export type ProductFindings = {
  contacts: FoundContact[];
  profile: SiteProfile;
  /** False when a lookup was skipped (GitHub API limit), so a later `enrich --retry-missing` should try again. */
  complete: boolean;
  /** The maker's site links a pricing page or a checkout; null when no site was read. */
  pricing: boolean | null;
};

/**
 * Finds public contact details, a logo and a description for a product.
 * Platform-hosted products (App Store, GitHub, Chrome Web Store...) are traced to the maker's own site first.
 */
export async function findContacts(product: { website: string; hnAuthors: string[] }): Promise<ProductFindings> {
  const contacts: FoundContact[] = [];
  const hasEmail = () => contacts.some((c) => c.kind === "email");
  const { key, platform } = productKey(product.website);
  let profile = NO_PROFILE;
  let complete = true;
  let pricing: boolean | null = null;

  let site: string | null = platform ? null : product.website;
  /** The site is the product's own, not its developer's or owner's, so its logo and description are the product's. */
  let siteIsProduct = !platform;
  let githubUser: string | null = null;

  if (platform === "appstore") {
    const app = await appStoreApp(key.replace(/^apps\.apple\.com\/id/, ""));
    site = app?.sellerUrl ?? null;
    profile = app?.profile ?? NO_PROFILE;
  } else if (platform === "github") {
    const [, owner, repo] = key.split("/");
    const repoPage = repo ? await githubRepo(owner, repo) : null;
    const ownerPage = await githubProfile(owner);
    contacts.push(...(repoPage?.contacts ?? []), ...(ownerPage?.contacts ?? []));
    site = repoPage?.website ?? ownerPage?.website ?? null;
    siteIsProduct = site !== null && site === repoPage?.website;
    githubUser = ownerPage?.isUser ? owner : null;
    if (ownerPage) profile = { logoUrl: `https://avatars.githubusercontent.com/${owner}`, description: repoPage?.description ?? null };
  } else if (platform === "playstore" || platform === "chromestore") {
    // Store listings show the developer's contact email and website.
    const page = await fetchText(product.website, { retries: 1 });
    for (const { email } of extractEmails(page.text)) {
      if (!/@(google|gmail-noreply|android|chromium)\.com$/.test(email)) {
        contacts.push({ kind: "email", value: email, foundOn: product.website });
      }
    }
    if (page.status < 400) profile = storeProfile(page);
  }

  // A developer "website" that is itself a profile elsewhere (LinkedIn, X...) is a link, not a site to crawl.
  if (site && site !== product.website && isPlatform(site)) {
    for (const s of extractSocials([site])) contacts.push({ ...s, foundOn: product.website });
    site = null;
  }
  if (site && site !== product.website) contacts.push({ kind: "website", value: site, foundOn: product.website });
  if (site) {
    try {
      const found = await crawlSite(site);
      contacts.push(...found.contacts);
      pricing = found.pricing;
      if (siteIsProduct) {
        profile = {
          logoUrl: found.profile.logoUrl ?? profile.logoUrl,
          description: profile.description ?? found.profile.description,
        };
      }
      if (platform !== "github" && !hasEmail()) contacts.push(...(await linkedGithub(found.contacts, site)));
    } catch (err) {
      if (contacts.length === 0 && product.hnAuthors.length === 0) throw err;
    }
  }
  for (const author of product.hnAuthors) contacts.push(...(await hnProfile(author)));

  // A GitHub user's public email only shows through the API. Without a token its 60 requests an hour
  // go to the products that still have no address.
  if (githubUser && !hasEmail()) {
    try {
      contacts.push(...(await githubOwner(githubUser)).contacts);
    } catch (err) {
      if (!(err instanceof RateLimitedError)) throw err;
      complete = false;
    }
  }
  return { contacts: dedupe(contacts), profile, complete, pricing };
}

/**
 * Whether the home page links a pricing page or a checkout, for products crawled before that was recorded.
 * One request; null when the page can't be read (error, bot wall, or an empty client-rendered shell).
 */
export async function sitePricing(website: string): Promise<boolean | null> {
  const home = await fetchSitePage(website, { retries: 0, timeoutMs: 10_000 });
  if (home.status >= 400 || !/html/i.test(home.contentType) || isChallenge(home.text) || looksClientRendered(home.text)) {
    return null;
  }
  const $ = cheerio.load(home.text);
  const links = $("a[href]")
    .map((_, el) => ({ href: $(el).attr("href") ?? "", text: $(el).text() }))
    .get();
  return linksPricing(links, new URL(home.url));
}

/** Logo and description only, for products checked before they were recorded: one or two requests. */
export async function findProfile(website: string): Promise<SiteProfile> {
  const { key, platform } = productKey(website);
  if (platform === "appstore") return (await appStoreApp(key.replace(/^apps\.apple\.com\/id/, "")))?.profile ?? NO_PROFILE;
  if (platform === "github") {
    const [, owner, repo] = key.split("/");
    const repoPage = repo ? await githubRepo(owner, repo) : null;
    if (!repoPage) return NO_PROFILE;
    return { logoUrl: `https://avatars.githubusercontent.com/${owner}`, description: repoPage.description };
  }
  if (platform === "playstore" || platform === "chromestore") {
    const page = await fetchText(website, { retries: 1 });
    return page.status < 400 ? storeProfile(page) : NO_PROFILE;
  }
  if (platform) return NO_PROFILE;

  const home = await fetchSitePage(website, { retries: 1 });
  if (home.status >= 400) throw new Error(`HTTP ${home.status}`);
  if (!/html/i.test(home.contentType) || isChallenge(home.text)) return NO_PROFILE;
  return finishProfile(readProfile(home.text, home.url), new URL("/", home.url).toString());
}
