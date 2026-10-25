// Which of a product's emails to write to, and how good it is. Used by the priority score; the mail and
// campaign code can use pickEmail() to pre-fill the address.

/** Consumer mailboxes: an address here is a person's own, not the company's. */
const FREEMAIL = new Set([
  "gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "ymail.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "protonmail.ch", "pm.me",
  "gmx.com", "gmx.de", "gmx.net", "web.de", "yandex.com", "yandex.ru", "ya.ru", "mail.ru", "qq.com", "163.com",
  "126.com", "zoho.com", "zohomail.com", "fastmail.com", "fastmail.fm", "hey.com", "tutanota.com", "tuta.io",
  "duck.com", "hotmail.co.uk", "yahoo.co.uk", "outlook.fr", "hotmail.fr", "orange.fr", "free.fr", "libero.it",
  "seznam.cz", "naver.com", "posteo.de", "mailbox.org", "skiff.com",
]);

/** Mailboxes nobody reads for a founder note: legal, billing, robots. */
const DEAD_END = /^(legal|privacy|privacidad|privacidade|gdpr|rgpd|dpo|dataprotection|data-protection|datenschutz|impressum|security|abuse|billing|invoices?|accounts?|accounting|finance|payments?|no-?reply|do-?not-?reply|donotreply|noreply|notifications?|alerts?|bounces?|unsubscribe|postmaster|hostmaster|webmaster|root|compliance|dmca|copyright|corrections|jobs|careers|hr|recruiting|talent|apply|ads|advertising)([._+-].*)?$/i;
/** Addresses a customer would write to: answered, but by whoever is on support duty. */
const SUPPORT = /^(support|soporte|suporte|supporto|assistance|aide|hilfe|destek|ayuda|help|helpdesk|care|service|customer.*|success|feedback|bugs?|tickets?|desk|orders?|legacy)([._+-].*)?$/i;
/** Shared inboxes a small team usually reads itself. */
const SHARED = /^(hello|hi|hey|hola|ola|bonjour|hallo|ciao|salut|merhaba|howdy|yo|contact|contacts|contactus|contact-us|contacto|contato|contatto|kontakt|team|info|mail|email|office|inquir(y|ies)|enquir(y|ies)|general|ask|talk|go|sales|partners?|partnerships?|press|media|pr|business|biz|marketing|community|studio|crew|people|social|letstalk|getintouch|start|admin|invites?|interviews?|welcome|join|demo|beta|waitlist|news|newsletter|updates|write|words?|ideas|questions?|thanks|humans|us|we|enterprise|api|dev|developers?|tech|ops|app|apps|product|design|content|editor|editorial|events|members|investors?|ir|launch|love|friends)([._+-].*)?$/i;
/** The founders' own inbox. */
const FOUNDER = /^(founders?|co-?founders?|ceo|cto|owner|me|maker)([._+-].*)?$/i;
/** Placeholders from forms and demos (you@example.com, chase@yourname.clova.email). */
const PLACEHOLDER = /^(example|test|user|username|name|yourname|your-?email|email|you|someone|somebody|john\.?doe|jane\.?doe|first\.?last|firstname|lastname)@|@([a-z0-9-]+\.)*(example|yourname|yourdomain|domain|company)\.[a-z]+$|@(yourname|example)\./i;
/**
 * Profile text glued to the address by older HN-profile reads ("site.comjane@site.com",
 * "jane@site.commeet.hn"); fixed in src/enrich, but some rows remain.
 */
function isGarbled(email: string): boolean {
  const [local, domain = ""] = email.toLowerCase().split("@");
  return local.includes("www.") || (domain.length > 0 && local.includes(domain)) || /\.(com|org|net|io)(www|meet|github|linkedin|twitter)\./.test(domain);
}

/** An address that can't be a real inbox for this product. */
export function isJunkEmail(email: string): boolean {
  return PLACEHOLDER.test(email) || isGarbled(email);
}

export type EmailTier =
  | "founder_profile" // the maker's own address from their HN or GitHub profile
  | "own_person" // a person's address on the product's own domain (jane@acme.com)
  | "own_shared" // hello@, contact@, team@ on the product's own domain
  | "own_support" // support@, help@ on the product's own domain
  | "personal" // a consumer mailbox (gmail...) published on the site: usually the maker's
  | "other_domain" // a company address on another domain (a parent company, an agency)
  | "store_listing" // an address read off an App Store / Chrome Web Store page, which also lists other apps
  | "dead_end"; // legal@, privacy@, billing@...

export type RankedEmail = { email: string; tier: EmailTier; points: number; label: string };

/** Points out of the 30 reachability points, and the Turkish reason the panel shows. */
export const EMAIL_TIERS: Record<EmailTier, { points: number; label: string }> = {
  founder_profile: { points: 30, label: "Kurucunun kendi e-postası" },
  own_person: { points: 30, label: "Kişiye özel e-posta" },
  own_shared: { points: 26, label: "Kendi domaininde e-posta" },
  own_support: { points: 22, label: "Destek e-postası" },
  personal: { points: 22, label: "Kişisel e-posta (Gmail vb.)" },
  other_domain: { points: 16, label: "Başka domainde e-posta" },
  store_listing: { points: 14, label: "Mağaza sayfasında e-posta" },
  dead_end: { points: 9, label: "Sadece hukuki/fatura e-postası" },
};

const MULTI_PART_SUFFIX = /\.(co|com|org|net|ac|gov|edu|ne|or|gen|ltd|plc)\.[a-z]{2}$/;

/** "app.acme.co.uk" → "acme.co.uk". Good enough for comparing domains; not a full public-suffix list. */
export function registrableDomain(host: string): string {
  const labels = host.toLowerCase().replace(/^www\./, "").split(".");
  const keep = MULTI_PART_SUFFIX.test(host) ? 3 : 2;
  return labels.slice(-keep).join(".");
}

/** "acme.co.uk" → "acme": lets hello@acme.io count as own for acme.com. */
function brand(host: string): string {
  return registrableDomain(host).split(".")[0];
}

/** The product's own domain, or null when it lives on a shared host (App Store, Chrome Web Store...). */
export function productDomain(key: string): string | null {
  return key.includes("/") ? null : key;
}

function isOwnDomain(emailDomain: string, domain: string | null): boolean {
  if (!domain) return false;
  if (emailDomain === domain || emailDomain.endsWith(`.${domain}`) || domain.endsWith(`.${emailDomain}`)) return true;
  const b = brand(domain);
  return b.length >= 3 && b === brand(emailDomain);
}

function hostOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** A local part that reads like a name: "jane", "jane.doe", "jdoe", "jane_d". */
function looksPersonal(local: string): boolean {
  return /^[a-z][a-z'-]{1,20}([._][a-z][a-z'-]{0,20})?\d{0,2}$/i.test(local);
}

export function rankEmail(email: string, foundOn: string | null, key: string): RankedEmail {
  const value = email.toLowerCase();
  const [local, emailDomain = ""] = value.split("@");
  const domain = productDomain(key);
  const fromProfile = !!foundOn && /^https?:\/\/(news\.ycombinator\.com\/user|github\.com\/)/.test(foundOn);
  const onStorePage = !domain && !!foundOn && hostOf(foundOn) === key.split("/")[0];
  const tier: EmailTier = (() => {
    if (DEAD_END.test(local)) return "dead_end";
    // An address the maker put in their own HN or GitHub profile reaches them, whatever the domain.
    if (fromProfile && !SUPPORT.test(local) && !SHARED.test(local)) return "founder_profile";
    if (onStorePage) return "store_listing";
    if (FREEMAIL.has(emailDomain)) return "personal";
    // On a shared host (App Store...) the developer's own domain is the best there is.
    if (isOwnDomain(emailDomain, domain) || !domain) {
      if (SUPPORT.test(local)) return "own_support";
      if (FOUNDER.test(local)) return "own_person";
      if (SHARED.test(local)) return "own_shared";
      return looksPersonal(local) ? "own_person" : "own_shared";
    }
    return "other_domain";
  })();
  return { email: value, tier, ...EMAIL_TIERS[tier] };
}

/**
 * The address to write to: the best-ranked one not in `suppressed`. Ties go to the shorter address
 * (jane@ over jane.doe.marketing@).
 */
export function pickEmail(
  emails: { email: string; foundOn: string | null }[],
  key: string,
  suppressed: ReadonlySet<string> = new Set(),
): RankedEmail | null {
  let best: RankedEmail | null = null;
  for (const { email, foundOn } of emails) {
    if (suppressed.has(email.toLowerCase()) || isJunkEmail(email)) continue;
    const ranked = rankEmail(email, foundOn, key);
    if (!best || ranked.points > best.points || (ranked.points === best.points && ranked.email.length < best.email.length)) {
      best = ranked;
    }
  }
  return best;
}
