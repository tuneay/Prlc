import * as cheerio from "cheerio";
import { fetchText, RateLimitedError } from "@/lib/http";
import { oneLine } from "./profile";
import { extractEmails, extractSocials, type FoundContact } from "./extract";

type GithubUser = { email: string | null; blog: string | null; twitter_username: string | null };

let githubBlockedUntil = 0;

export const githubBlocked = () => Date.now() < githubBlockedUntil;

/** Public profile of a GitHub user via the API. Uses GITHUB_TOKEN when set (5000 req/h instead of 60). */
export async function githubOwner(owner: string): Promise<{ contacts: FoundContact[]; blog: string | null }> {
  const url = `https://api.github.com/users/${encodeURIComponent(owner)}`;
  if (Date.now() < githubBlockedUntil) throw new RateLimitedError(url, 429);
  const headers: Record<string, string> = { accept: "application/vnd.github+json", "user-agent": "PrLc" };
  if (process.env.GITHUB_TOKEN) headers.authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    githubBlockedUntil = reset ? reset * 1000 : Date.now() + 15 * 60_000;
    throw new RateLimitedError(url, res.status);
  }
  if (!res.ok) return { contacts: [], blog: null };
  const user = (await res.json()) as GithubUser;
  const foundOn = `https://github.com/${owner}`;
  const contacts: FoundContact[] = [];
  if (user.email) contacts.push({ kind: "email", value: user.email.toLowerCase(), foundOn });
  if (user.twitter_username) contacts.push({ kind: "x", value: `https://x.com/${user.twitter_username}`, foundOn });
  const blog = user.blog ? (/^https?:\/\//.test(user.blog) ? user.blog : `https://${user.blog}`) : null;
  return { contacts, blog };
}

/** Addresses in a README the maker wrote, leaving out code samples. */
function readmeEmails(html: string, foundOn: string): FoundContact[] {
  const $ = cheerio.load(html);
  $("pre, code").remove();
  return extractEmails($.html()).map(({ email }) => ({ kind: "email", value: email, foundOn }));
}

function findKey(value: unknown, key: string): unknown {
  if (!value || typeof value !== "object") return undefined;
  if (key in value) return (value as Record<string, unknown>)[key];
  for (const child of Object.values(value)) {
    const found = findKey(child, key);
    if (found !== undefined) return found;
  }
  return undefined;
}

export type GithubRepoPage = { website: string | null; description: string | null; contacts: FoundContact[] };

/**
 * The About box and README of a public repo, read from its github.com page, which robots.txt allows.
 * Costs no API quota. Null when the repo is gone or private.
 */
export async function githubRepo(owner: string, repo: string): Promise<GithubRepoPage | null> {
  const foundOn = `https://github.com/${owner}/${repo}`;
  const page = await fetchText(foundOn, { retries: 1 });
  if (page.status !== 200) return null;

  let about: { website?: string | null; description?: string | null } | undefined;
  let docs: { preferredFileType?: string; richText?: string | null }[] = [];
  const $ = cheerio.load(page.text);
  $('script[type="application/json"][data-target$="embeddedData"]').each((_, el) => {
    let data: unknown;
    try {
      data = JSON.parse($(el).text());
    } catch {
      return;
    }
    about ??= findKey(data, "sidebarAbout") as typeof about;
    const files = findKey(data, "overviewFiles");
    if (Array.isArray(files) && docs.length === 0) docs = files;
  });

  const readme = docs
    .filter((f) => /readme|security/i.test(f.preferredFileType ?? ""))
    .map((f) => f.richText ?? "")
    .join("\n");
  const html = readme || ($("article.markdown-body").html() ?? "");
  const contacts = readmeEmails(html, foundOn);
  const $readme = cheerio.load(html);
  const links = $readme("a[href]")
    .map((_, el) => $readme(el).attr("href") ?? "")
    .get();
  for (const s of extractSocials(links)) contacts.push({ ...s, foundOn });

  const website = about?.website?.trim() || null;
  return {
    website: website && URL.canParse(website) ? website : null,
    description: oneLine(
      about
        ? about.description
        : $('meta[name="description"]')
            .attr("content")
            ?.replace(/ - [^ ]+\/[^ ]+$/, "")
            .replace(/^Contribute to \S+ development by creating an account on GitHub\.$/, ""),
    ),
    contacts,
  };
}

export type GithubProfilePage = {
  website: string | null;
  contacts: FoundContact[];
  /** A personal account: its public email is only visible through the API. Organizations show theirs on the page. */
  isUser: boolean;
};

/** Website, links, organization email and profile README from a user's or organization's github.com page. */
export async function githubProfile(owner: string): Promise<GithubProfilePage | null> {
  const foundOn = `https://github.com/${owner}`;
  const page = await fetchText(foundOn, { retries: 1 });
  if (page.status !== 200) return null;
  const $ = cheerio.load(page.text);
  const contacts: FoundContact[] = [];

  // Organizations list their email as an entity-encoded mailto: link.
  const emails = $('a[itemprop="email"][href^="mailto:"]')
    .map((_, el) => $(el).attr("href") ?? "")
    .get();
  for (const { email } of extractEmails(emails.join(" "))) contacts.push({ kind: "email", value: email, foundOn });
  contacts.push(...readmeEmails($("article.markdown-body").html() ?? "", foundOn));
  const links = $('a[rel~="me"]')
    .map((_, el) => $(el).attr("href") ?? "")
    .get();
  for (const s of extractSocials(links)) contacts.push({ ...s, foundOn });

  // Some people put their email in the website field.
  let website = $('a[itemprop="url"], [itemprop="url"] a').first().attr("href")?.trim() || null;
  const asEmail = website?.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (asEmail && /^[^@/\s]+@[^@/\s]+\.[a-z]{2,}$/i.test(asEmail)) {
    contacts.push(...extractEmails(asEmail).map(({ email }) => ({ kind: "email" as const, value: email, foundOn })));
    website = null;
  }
  return {
    website: website && URL.canParse(website) ? website : null,
    contacts,
    isUser: /schema\.org\/Person/.test(page.text),
  };
}
