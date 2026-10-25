import * as cheerio from "cheerio";
import type { CheerioAPI } from "cheerio";

export type ContactKind = "email" | "x" | "linkedin" | "github" | "instagram" | "youtube" | "discord" | "website";
export type FoundContact = { kind: ContactKind; value: string; foundOn: string };

const EMAIL_RE = /[a-z0-9][a-z0-9._%+-]*@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/gi;
const ASSET_TLD = /\.(png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|woff2?|ttf|mp4|webm)$/i;
const PLACEHOLDER_DOMAIN =
  /@(example|domain|email|yourdomain|yourcompany|yoursite|company|test|mysite|website|acme)\.(com|org|net|io|co)$|@(ornek|beispiel|exemple|esempio|ejemplo|exemplo|voorbeeld|przyklad|acme|piedpiper|hooli|initech|globex)\.[a-z.]+$/i;
const JUNK_DOMAIN = /@([a-z0-9-]+\.)*(sentry\.io|sentry-next\.wixpress\.com|wixpress\.com|sentry\.wixpress\.com)$/i;
const PLACEHOLDER_LOCAL = /^(name|your|you|user|username|email|john|jane|john\.doe|jane\.doe|someone|me|first\.last)@/i;
const RESERVED_TLD = /\.(example|test|invalid|localhost|local)$/i;
const NO_REPLY = /^[^@]*(no-?reply|do-?not-?reply)[^@]*@|^(bounce|mailer-daemon|postmaster)[@+.]/i;
/** SSH remotes in install instructions: `git clone git@github.com:...`. */
const GIT_REMOTE = /^git@(github\.com|gitlab\.com|bitbucket\.org|codeberg\.org)$/i;

/** Words that introduce an address as the way to reach the people behind the site. */
const CONTACT_CUE =
  /\b(contact|reach|write to|questions?|feedback|get in touch|say (hi|hello)|drop (us|me) a (line|note)|inquir|enquir|made by|built by|created by|support|e-?mail (us|me))\b/i;

export type ExtractedEmail = {
  email: string;
  /**
   * Published on purpose: a mailto: link, a Cloudflare-protected or spelled-out address,
   * schema.org contact data, or text that introduces it as a way to get in touch.
   */
  linked: boolean;
};

/** The address in `raw` ("Name <me@acme.com>", "me@acme.com?subject=..."), unless it is a placeholder or junk. */
function cleanEmail(raw: string): string | null {
  const address = raw.toLowerCase().match(new RegExp(EMAIL_RE.source, "i"))?.[0];
  if (!address) return null;
  const email = address.replace(/^(u00[0-9a-f]{2})+/, "").replace(/\.$/, "");
  if (
    email.length > 80 ||
    ASSET_TLD.test(email) ||
    RESERVED_TLD.test(email) ||
    PLACEHOLDER_DOMAIN.test(email) ||
    PLACEHOLDER_LOCAL.test(email) ||
    JUNK_DOMAIN.test(email) ||
    NO_REPLY.test(email) ||
    GIT_REMOTE.test(email) ||
    /^[0-9a-f]{16,}@/.test(email)
  ) {
    return null;
  }
  return email;
}

/** Rewrites "name [at] domain [dot] com" and similar spellings people use to dodge scrapers. */
export function deobfuscate(text: string): string {
  return text
    .replace(/\s*[[({]\s*(?:at|@)\s*[\])}]\s*/gi, "@")
    .replace(/\s*[[({]\s*dot\s*[\])}]\s*/gi, ".")
    .replace(/\b([a-z0-9._%+-]+)\s+at\s+([a-z0-9-]+)\s+dot\s+([a-z]{2,24})\b/gi, "$1@$2.$3");
}

/**
 * The text a visitor sees: no scripts, styles or inline SVG, whitespace collapsed. Text nodes are joined
 * with spaces, so `<a>me@acme.com</a><span>Docs</span>` doesn't read as "me@acme.comDocs".
 */
export function visibleText($: CheerioAPI): string {
  const body = $("body").clone();
  body.find("script, style, noscript, template, svg").remove();
  const parts: string[] = [];
  body
    .find("*")
    .addBack()
    .contents()
    .each((_, node) => {
      if (node.type === "text") parts.push(node.data);
    });
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function extractEmails(html: string): ExtractedEmail[] {
  const found = new Map<string, boolean>();
  const add = (raw: string, linked: boolean) => {
    const email = cleanEmail(raw);
    if (email) found.set(email, linked || (found.get(email) ?? false));
  };

  // Form placeholders ("juanita@correo.com") are examples of what to type, not addresses.
  for (const match of html.replace(/\splaceholder\s*=\s*("[^"]*"|'[^']*')/gi, "").matchAll(EMAIL_RE)) add(match[0], false);

  // Cloudflare "email protection" replaces addresses with an XOR-encoded hex string.
  for (const [, hex] of html.matchAll(/(?:data-cfemail="|email-protection#)([0-9a-f]{4,})/gi)) {
    const key = parseInt(hex.slice(0, 2), 16);
    let decoded = "";
    for (let i = 2; i < hex.length; i += 2) decoded += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16) ^ key);
    if (decoded.includes("@")) add(decoded, true);
  }

  const $ = cheerio.load(html);
  // Attribute values come back entity-decoded, which also catches `mailto:&#x73;&#x75;...`.
  $("a[href]").each((_, el) => {
    const mailto = ($(el).attr("href") ?? "").match(/^\s*mailto:([^?]+)/i);
    // Decoding can reveal an encoded "?subject=...": take only the addresses.
    if (mailto) for (const [address] of safeDecode(mailto[1]).matchAll(EMAIL_RE)) add(address, true);
  });
  $('script[type="application/ld+json"]').each((_, el) => {
    for (const [, value] of $(el).text().matchAll(/"email"\s*:\s*"(?:mailto:)?([^"]+)"/gi)) add(value.trim(), true);
  });

  // Forms are left out: their labels and hints show example addresses ("ada@corp.io").
  $("form, input, textarea, select").remove();
  const text = visibleText($);
  const contactBlocks = $('footer, address, [id*="footer" i], [id*="contact" i]')
    .map((_, el) => $(el).text())
    .get()
    .join(" ");
  // The cue must come right before this address, not before an earlier one.
  let previousEnd = 0;
  for (const match of text.matchAll(EMAIL_RE)) {
    const before = text.slice(Math.max(previousEnd, match.index - 50), match.index);
    add(match[0], CONTACT_CUE.test(before) || contactBlocks.includes(match[0]));
    previousEnd = match.index + match[0].length;
  }
  // Spelled out on purpose ("hello [at] acme [dot] com").
  for (const match of deobfuscate(text).matchAll(EMAIL_RE)) {
    if (!text.toLowerCase().includes(match[0].toLowerCase())) add(match[0], true);
  }
  return [...found].map(([email, linked]) => ({ email, linked }));
}

const SOCIAL_PATTERNS: { kind: ContactKind; re: RegExp; normalize: (m: RegExpMatchArray) => string | null }[] = [
  {
    kind: "x",
    re: /^https?:\/\/(?:www\.|mobile\.)?(?:twitter|x)\.com\/([A-Za-z0-9_]{1,15})\/?(?:\?.*)?$/,
    normalize: (m) =>
      /^(intent|share|home|i|search|hashtag|login|signup|explore|settings|privacy|tos)$/i.test(m[1])
        ? null
        : `https://x.com/${m[1]}`,
  },
  {
    kind: "linkedin",
    re: /^https?:\/\/(?:[a-z]{2,3}\.)?linkedin\.com\/(company|in|school|showcase)\/([^/?#]+)/i,
    normalize: (m) => `https://www.linkedin.com/${m[1].toLowerCase()}/${decodeURIComponent(m[2])}`,
  },
  {
    kind: "github",
    re: /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})(?:\/([A-Za-z0-9._-]+))?\/?(?:[?#].*)?$/,
    normalize: (m) =>
      /^(features|pricing|about|login|join|sponsors|marketplace|topics|orgs|enterprise|security|site|contact|explore|collections|trending|readme|customer-stories)$/i.test(
        m[1],
      )
        ? null
        : `https://github.com/${m[1]}${m[2] ? `/${m[2]}` : ""}`,
  },
  {
    kind: "instagram",
    re: /^https?:\/\/(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:\?.*)?$/,
    normalize: (m) => (/^(p|reel|explore|accounts)$/i.test(m[1]) ? null : `https://www.instagram.com/${m[1]}`),
  },
  {
    kind: "youtube",
    re: /^https?:\/\/(?:www\.)?youtube\.com\/(@[A-Za-z0-9._-]+|c\/[^/?#]+|channel\/[^/?#]+)/,
    normalize: (m) => `https://www.youtube.com/${m[1]}`,
  },
  {
    kind: "discord",
    re: /^https?:\/\/(?:www\.)?(?:discord\.gg|discord\.com\/invite)\/([A-Za-z0-9-]+)/,
    normalize: (m) => `https://discord.gg/${m[1]}`,
  },
];

export function extractSocials(hrefs: string[]): { kind: ContactKind; value: string }[] {
  const out = new Map<string, { kind: ContactKind; value: string }>();
  for (const href of hrefs) {
    for (const { kind, re, normalize } of SOCIAL_PATTERNS) {
      const m = href.match(re);
      const value = m && normalize(m);
      if (value) out.set(`${kind} ${value.toLowerCase()}`, { kind, value });
    }
  }
  return [...out.values()];
}

export function dedupe(contacts: FoundContact[]): FoundContact[] {
  const seen = new Map<string, FoundContact>();
  for (const c of contacts) {
    const id = `${c.kind} ${c.value.toLowerCase()}`;
    if (!seen.has(id)) seen.set(id, c);
  }
  return [...seen.values()];
}
