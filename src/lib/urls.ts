const TRACKING_PARAMS = /^(ref|ref_src|source|via|utm_[a-z]+|fbclid|gclid|mc_[a-z]+)$/i;

/** Normalizes a product URL: https, no tracking params, no fragment. Returns null for non-web URLs. */
export function cleanWebsite(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(name)) url.searchParams.delete(name);
  }
  url.hash = "";
  url.hostname = url.hostname.toLowerCase();
  const out = url.toString();
  return url.pathname === "/" && !url.search ? out.replace(/\/$/, "") : out;
}

export type ProductKey = {
  key: string;
  /**
   * The URL lives on a platform many products share (App Store, GitHub...).
   * Crawling the host would find the platform's contacts, not the maker's.
   */
  platform: "appstore" | "playstore" | "chromestore" | "github" | "other" | null;
};

/** Hosts shared by many products, with how many path segments identify one product. Keys omit "www.". */
const PATH_KEYED_HOSTS: Record<string, number> = {
  "github.com": 2,
  "gist.github.com": 2,
  "gitlab.com": 2,
  "codeberg.org": 2,
  "bitbucket.org": 2,
  "sourceforge.net": 2,
  "huggingface.co": 3,
  "pypi.org": 2,
  "npmjs.com": 2,
  "crates.io": 2,
  "addons.mozilla.org": 4,
  "apps.microsoft.com": 3,
  "apps.shopify.com": 1,
  "testflight.apple.com": 2,
  "store.steampowered.com": 2,
  "wordpress.org": 3,
  "figma.com": 3,
  "zenodo.org": 2,
  "arxiv.org": 2,
  "reddit.com": 2,
  "x.com": 1,
  "twitter.com": 1,
  "linkedin.com": 2,
  "youtube.com": 1,
  "youtu.be": 1,
  "vimeo.com": 1,
  "loom.com": 2,
  "medium.com": 1,
  "dev.to": 2,
  "substack.com": 1,
  "docs.google.com": 3,
  "drive.google.com": 3,
  "claude.ai": 3,
  "chatgpt.com": 2,
  "producthunt.com": 2,
  "news.ycombinator.com": 0,
  "t.me": 1,
  "discord.gg": 1,
  "discord.com": 2,
};

const CODE_HOSTS = new Set(["github.com", "gitlab.com", "codeberg.org", "bitbucket.org"]);

/** Dedupe key for a product URL: the bare domain, or host + identifying path on shared platforms. */
export function productKey(website: string): ProductKey {
  const url = new URL(website);
  const host = url.hostname.toLowerCase();
  const segments = url.pathname.split("/").filter(Boolean);

  if (host === "apps.apple.com" || host === "itunes.apple.com") {
    const id = url.pathname.match(/id(\d+)/)?.[1];
    return { key: `apps.apple.com/id${id ?? segments.join("/")}`, platform: "appstore" };
  }
  if (host === "play.google.com") {
    const id = url.searchParams.get("id");
    return { key: `play.google.com/${id ?? segments.join("/")}`, platform: "playstore" };
  }
  if (host === "chromewebstore.google.com" || host === "chrome.google.com") {
    const id = segments.find((s) => /^[a-p]{32}$/.test(s));
    return { key: `chromewebstore.google.com/${id ?? segments.join("/")}`, platform: "chromestore" };
  }
  if (host === "marketplace.visualstudio.com") {
    return { key: `${host}/${url.searchParams.get("itemName") ?? segments.join("/")}`, platform: "other" };
  }
  const bare = host.replace(/^www\./, "");
  if ((bare === "youtube.com" || bare === "m.youtube.com") && url.searchParams.has("v")) {
    return { key: `youtube.com/watch?v=${url.searchParams.get("v")}`, platform: "other" };
  }
  if (bare in PATH_KEYED_HOSTS) {
    const path = segments.slice(0, PATH_KEYED_HOSTS[bare]).join("/").toLowerCase();
    return {
      key: path ? `${bare}/${path}` : bare,
      platform: bare === "github.com" ? "github" : "other",
    };
  }
  return { key: bare, platform: null };
}

/** Why a launch link isn't a product site of its own. Such launches are kept but never become products. */
export type SkipReason =
  /** A repo, package, notebook or model: github.com/acme/tool, npmjs.com/package/tool. */
  | "code-host"
  /** A post, profile, video or chat invite: x.com/acme, youtube.com/watch?v=…, reddit.com/r/…. */
  | "social"
  /** A document, drive file, AI chat or paper: docs.google.com/…, claude.ai/public/…, arxiv.org/abs/…. */
  | "shared-doc"
  /** Free or preview hosting under someone else's domain: acme.vercel.app, acme.github.io, acme.blogspot.com. */
  | "free-subdomain"
  /** A raw IP, localhost, tunnel, dynamic DNS name or custom port. */
  | "dev-host"
  /** Not a usable web address, or a link shortener hiding the real one. */
  | "invalid";

/**
 * Shared domains and why a link into them is skipped. A subdomain or a path on one of these is someone's
 * content there; the bare home page is the platform itself, which can be a launch of its own (YC lists Replit).
 * Keys omit "www.".
 */
const SKIPPED_DOMAINS: Record<string, SkipReason> = {
  ...domains("code-host", [
    "github.com", "githubusercontent.com", "github.dev", "gitlab.com", "codeberg.org", "bitbucket.org",
    "sourceforge.net", "sr.ht", "gitee.com", "launchpad.net", "huggingface.co", "hf.co", "kaggle.com",
    "colab.research.google.com", "codepen.io", "codesandbox.io", "stackblitz.com", "replit.com", "glitch.com",
    "jsfiddle.net", "observablehq.com", "npmjs.com", "pypi.org", "crates.io", "docs.rs", "pkg.go.dev",
    "rubygems.org", "packagist.org", "nuget.org", "jsr.io", "deno.land", "docker.com", "anaconda.org",
    "greasyfork.org",
  ]),
  ...domains("social", [
    "x.com", "twitter.com", "linkedin.com", "lnkd.in", "reddit.com", "redd.it", "facebook.com", "instagram.com",
    "threads.net", "threads.com", "tiktok.com", "youtube.com", "youtu.be", "vimeo.com", "loom.com", "twitch.tv",
    "bsky.app", "bsky.social", "mastodon.social", "discord.gg", "discord.com", "t.me", "telegram.me", "wa.me",
    "medium.com", "dev.to", "hashnode.com", "ycombinator.com", "producthunt.com", "indiehackers.com",
    "stackoverflow.com", "stackexchange.com", "quora.com", "linktr.ee", "beacons.ai", "bio.link", "spotify.com",
    "podcasts.apple.com", "soundcloud.com", "patreon.com", "ko-fi.com", "buymeacoffee.com", "kickstarter.com",
    "indiegogo.com",
  ]),
  ...domains("shared-doc", [
    "google.com", "forms.gle", "notion.so", "notion.site", "dropbox.com", "box.com", "onedrive.live.com",
    "1drv.ms", "sharepoint.com", "icloud.com", "claude.ai", "claude.site", "chatgpt.com", "chat.openai.com",
    "chat.deepseek.com", "perplexity.ai", "poe.com", "character.ai", "grok.com", "copilot.microsoft.com",
    "figma.com", "pastebin.com", "hackmd.io", "archive.org", "wikipedia.org", "typeform.com", "tally.so",
    "airtable.com", "calendly.com", "arxiv.org", "zenodo.org", "researchgate.net", "ssrn.com", "osf.io",
    "biorxiv.org", "medrxiv.org", "openreview.net", "doi.org",
  ]),
  ...domains("free-subdomain", [
    // Static and app hosting
    "github.io", "gitlab.io", "codeberg.page", "pages.dev", "workers.dev", "vercel.app", "now.sh", "netlify.app",
    "netlify.com", "herokuapp.com", "onrender.com", "railway.app", "fly.dev", "deno.dev", "web.app",
    "firebaseapp.com", "appspot.com", "run.app", "cloudfunctions.net", "azurewebsites.net", "azurestaticapps.net",
    "cloudapp.net", "amazonaws.com", "cloudfront.net", "elasticbeanstalk.com", "ondigitalocean.app", "koyeb.app",
    "replit.app", "repl.co", "replit.dev", "glitch.me", "surge.sh", "neocities.org", "nekoweb.org", "tiiny.site",
    "w3spaces.com", "000webhostapp.com", "wasmer.app", "pythonanywhere.com", "code.run", "lamdera.app",
    "laravel.cloud", "val.run", "val.town", "csb.app", "stackblitz.io", "webcontainer.io", "gitpod.io",
    // AI app builders and demos
    "hf.space", "gradio.live", "streamlit.app", "lovable.app", "lovableproject.com", "bolt.host", "base44.app",
    "manus.space", "windsurf.build", "vusercontent.net", "chatgpt.site", "zocomputer.io", "exe.xyz", "puter.com",
    "puter.site",
    // Site builders, blogs and storefronts
    "blogspot.com", "blogger.com", "wordpress.com", "wixsite.com", "weebly.com", "webflow.io", "framer.website",
    "framer.app", "framer.ai", "framer.media", "carrd.co", "super.site", "softr.app", "bubbleapps.io",
    "glide.page", "glideapp.io", "typedream.app", "mystrikingly.com", "square.site", "godaddysites.com",
    "myshopify.com", "tilda.ws", "webnode.page", "site123.me", "jimdosite.com", "canva.site", "ghost.io",
    "hashnode.dev", "bearblog.dev", "tumblr.com", "substack.com", "beehiiv.com", "mataroa.blog", "write.as",
    "itch.io", "gumroad.com", "lemonsqueezy.com", "sell.app", "topmate.io", "goatcounter.com",
    // Docs hosting and free names
    "readthedocs.io", "rtfd.io", "gitbook.io", "mintlify.app", "is-a.dev", "js.org", "omg.lol", "eu.org",
  ]),
  ...domains("dev-host", [
    "ngrok.io", "ngrok.app", "ngrok.dev", "ngrok-free.app", "ngrok-free.dev", "trycloudflare.com", "loca.lt",
    "localtunnel.me", "serveo.net", "pinggy.link", "pinggy.online", "tunnelmole.net", "lhr.life", "localhost.run",
    "devtunnels.ms", "ts.net", "sslip.io", "nip.io", "xip.io", "ddns.net", "duckdns.org", "no-ip.org", "no-ip.biz",
    "hopto.org", "zapto.org", "sytes.net", "myftp.org", "redirectme.net", "dyndns.org", "dynu.net", "dynv6.net",
    "freeddns.org", "mooo.com", "afraid.org",
  ]),
  ...domains("invalid", [
    "bit.ly", "t.co", "tinyurl.com", "goo.gl", "ow.ly", "buff.ly", "rebrand.ly", "is.gd", "cutt.ly", "shorturl.at",
    "example.com", "example.org", "example.net",
  ]),
};

/** Store listings under a skipped domain. They are real products, and enrichment traces them to the maker. */
const STORE_HOSTS = new Set([
  "play.google.com",
  "chromewebstore.google.com",
  "chrome.google.com",
  "workspace.google.com",
]);

function domains(reason: SkipReason, list: string[]): Record<string, SkipReason> {
  return Object.fromEntries(list.map((domain) => [domain, reason]));
}

/** Why this launch link shouldn't become a product, or null when it is a product site of its own. */
export function skipReason(website: string): SkipReason | null {
  let url: URL;
  try {
    url = new URL(website);
  } catch {
    return "invalid";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "invalid";
  const host = url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (/^\d+(\.\d+){3}$/.test(host) || host.startsWith("[")) return "dev-host";
  if (host === "localhost" || /\.(localhost|local|internal|lan|home\.arpa)$/.test(host)) return "dev-host";
  if (!/^([a-z0-9_-]+\.)+([a-z]{2,63}|xn--[a-z0-9-]+)$/.test(host)) return "invalid";
  if (url.port) return "dev-host";

  const hasPath = url.pathname.split("/").some(Boolean) || url.search.length > 1;
  if (STORE_HOSTS.has(host) || (host === "figma.com" && url.pathname.startsWith("/community/"))) return null;
  for (let domain = host; domain.includes("."); domain = domain.slice(domain.indexOf(".") + 1)) {
    const reason = SKIPPED_DOMAINS[domain];
    if (reason && (domain !== host || hasPath)) return reason;
  }
  return null;
}

/** A readable name when a source gives none: the repo or app slug on shared hosts, else the domain. */
export function fallbackName(website: string): string {
  const { key } = productKey(website);
  const host = key.split("/")[0];
  if (CODE_HOSTS.has(host)) return key.split("/").pop() ?? key;
  return host;
}
