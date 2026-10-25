// The priority formula: what makes a product a good founder-outreach target. Pure, so it can be read and
// tested apart from the database. See README.md in this folder for the reasoning behind each weight.
import { BIG_COMPANY_DOMAINS } from "./big-companies";
import { isJunkEmail, pickEmail, productDomain, registrableDomain } from "./email";

/** Everything the formula reads about one product, gathered by one query in index.ts. */
export type ProductFeatures = {
  key: string;
  /** Legacy single-campaign status on products. */
  status: string;
  checked: boolean;
  contactsError: string | null;
  hasLogo: boolean;
  hasDescription: boolean;
  sources: string[];
  /** Days since the latest past launch on a launch platform (Product Hunt, Show HN, TinyLaunch, Fazier, DevHunt). */
  daysSinceLaunch: number | null;
  /** Days until a scheduled launch, when one is less than 60 days away. */
  daysToLaunch: number | null;
  daysSinceYc: number | null;
  ycBatch: string | null;
  ycTeamSize: number | null;
  ycStage: string | null;
  antlerYear: number | null;
  daysSinceHiring: number | null;
  /** Distinct monthly "Who is hiring?" threads the company posted in. */
  hiringPosts: number;
  /** A hiring post mentions Series B or later, a stock exchange, or hundreds of employees. */
  lateStage: boolean;
  /** A hiring post mentions pre-seed/seed or a founding engineer. */
  earlyStage: boolean;
  firstSeenYear: number | null;
  hnPoints: number | null;
  /** Best percentile of the product's launch score among launches of the same source (0–1). */
  bestPct: number | null;
  bestSource: string | null;
  /** A Show HN titled "I built/made…": a solo maker. */
  solo: boolean;
  /** Fazier lists the product as Paid or Freemium. */
  paid: boolean;
  /** The crawl found a pricing page or checkout link on the site (null: not crawled with that check). */
  hasPricing: boolean | null;
  /** Maker X/LinkedIn handles the launch platforms list (TinyLaunch, Fazier, DevHunt). */
  makerSocials: number;
  emails: { email: string; foundOn: string | null }[];
  socialKinds: string[];
  outreachStatuses: string[];
  suppressed: string[];
};

export type Signal = { group: Group; points: number; reason?: string; salience: number };
type Group = "recency" | "reach" | "founder" | "activity" | "penalty";

export type ScoreResult = { score: number; reasons: string[]; signals: Signal[] };

export const WEIGHTS = { recency: 35, reach: 30, founder: 15, activity: 20 } as const;

const LAUNCH_PLATFORMS = ["producthunt", "showhn", "tinylaunch", "fazier", "devhunt"];
const TRACTION_LABEL: Record<string, string> = {
  showhn: "HN'de öne çıktı",
  tinylaunch: "TinyLaunch'ta öne çıktı",
  fazier: "Fazier'de öne çıktı",
  devhunt: "DevHunt'ta öne çıktı",
};
const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];

/** Straight line between (x0, y0) and (x1, y1). */
function lerp(x: number, x0: number, x1: number, y0: number, y1: number): number {
  return y0 + ((Math.min(Math.max(x, x0), x1) - x0) / (x1 - x0)) * (y1 - y0);
}

/**
 * How "just launched" a launch d days ago is, 0–1. The best time to write is 1–3 weeks after launch:
 * the first days are buried in vote sellers and directory spam, and after a week the traffic graph
 * flattens and the founder asks "now what?" (reports/Kurucuların cold email yanıt psikolojisi.md).
 */
export function launchFreshness(d: number): number {
  if (d < 7) return 0.85;
  if (d <= 21) return 1;
  if (d <= 45) return lerp(d, 21, 45, 1, 0.7);
  if (d <= 90) return lerp(d, 45, 90, 0.7, 0.45);
  if (d <= 180) return lerp(d, 90, 180, 0.45, 0.28);
  if (d <= 365) return lerp(d, 180, 365, 0.28, 0.15);
  if (d <= 730) return lerp(d, 365, 730, 0.15, 0.05);
  return lerp(d, 730, 1460, 0.05, 0);
}

function launchReason(d: number, now: Date): string {
  if (d < 7) return "Son 7 günde lansman";
  if (d <= 21) return "Lansmandan 1–3 hafta sonra";
  if (d <= 30) return "Son 30 günde lansman";
  if (d <= 90) return "Son 3 ayda lansman";
  if (d <= 365) return "Son 1 yılda lansman";
  return `${yearAgo(d, now)} lansmanı`;
}

function yearAgo(days: number, now: Date): number {
  return new Date(now.getTime() - days * 86_400_000).getUTCFullYear();
}

/** "Fall 2026" → the month the batch starts. */
function batchStart(batch: string | null): Date | null {
  const m = batch?.match(/^(Winter|Spring|Summer|Fall)\s+(\d{4})$/);
  if (!m) return null;
  const month = { Winter: 0, Spring: 3, Summer: 5, Fall: 8 }[m[1] as "Winter" | "Spring" | "Summer" | "Fall"];
  return new Date(Date.UTC(Number(m[2]), month, 1));
}

function recency(f: ProductFeatures, now: Date): Signal {
  const options: { value: number; reason: string }[] = [];
  if (f.daysSinceLaunch !== null) {
    options.push({ value: launchFreshness(f.daysSinceLaunch), reason: launchReason(f.daysSinceLaunch, now) });
  }
  if (f.daysToLaunch !== null) options.push({ value: 0.55, reason: "Lansmanı yaklaşıyor" });
  // A YC company's directory launch date means something only for recent batches; older companies'
  // dates move when their profile is edited.
  const batch = batchStart(f.ycBatch);
  if (batch) {
    const daysSinceBatch = (now.getTime() - batch.getTime()) / 86_400_000;
    if (daysSinceBatch < 548) {
      options.push({ value: launchFreshness(f.daysSinceYc ?? daysSinceBatch), reason: `Yeni YC şirketi (${f.ycBatch})` });
    } else {
      options.push({ value: launchFreshness(daysSinceBatch), reason: `YC ${f.ycBatch}` });
    }
  }
  // Hiring is a sign of life, not a launch: a quarter of the weight at most.
  if (f.daysSinceHiring !== null) {
    const d = f.daysSinceHiring;
    const when = new Date(now.getTime() - d * 86_400_000);
    const reason =
      d <= 45
        ? `HN'de iş ilanı (${MONTHS[when.getUTCMonth()]} ${when.getUTCFullYear()})`
        : d <= 365
          ? "Son 1 yılda HN'de iş ilanı"
          : `Son iş ilanı ${when.getUTCFullYear()}`;
    options.push({ value: 0.25 * launchFreshness(d), reason });
  }
  // Antler only gives the investment year.
  if (f.antlerYear !== null) {
    const age = now.getUTCFullYear() - f.antlerYear;
    options.push({ value: age <= 0 ? 0.3 : age === 1 ? 0.15 : 0.05, reason: `Antler ${f.antlerYear} yatırımı` });
  }
  const best = options.sort((a, b) => b.value - a.value)[0];
  if (!best) return { group: "recency", points: 0, reason: "Lansman tarihi yok", salience: 12 };
  const points = best.value * WEIGHTS.recency;
  // A stale launch is worth saying too: it is why an otherwise good product sits low.
  return { group: "recency", points, reason: best.reason, salience: Math.max(points, (WEIGHTS.recency - points) * 0.6) };
}

/** Subdomains that are the product's own app, not a side project: app.acme.com, get.acme.com. */
const APP_SUBDOMAIN = /^(www|app|apps|get|try|use|go|my|beta|web|en|home|join|hello|start|dashboard|platform|portal|console|studio|cloud)\./;

const BLOCKED = /^(HTTP (401|403|429)|bot protection)/i;

function reach(f: ProductFeatures): Signal[] {
  const suppressed = new Set(f.suppressed.map((e) => e.toLowerCase()));
  const best = pickEmail(f.emails, f.key, suppressed);
  if (best) return [{ group: "reach", points: best.points, reason: best.label, salience: best.points }];

  const signals: Signal[] = [];
  if (f.emails.some((e) => suppressed.has(e.email.toLowerCase()) && !isJunkEmail(e.email))) {
    signals.push({ group: "penalty", points: -10, reason: "E-posta engelli listesinde", salience: 40 });
  }
  const socials = new Set(f.socialKinds);
  const social =
    socials.has("x") || f.makerSocials > 0
      ? { points: 9, reason: "Sadece sosyal medya (X)" }
      : socials.has("linkedin")
        ? { points: 7, reason: "Sadece sosyal medya (LinkedIn)" }
        : socials.size > 0
          ? { points: 4, reason: "Sadece sosyal medya" }
          : null;
  if (!f.checked) {
    // Not crawled yet. About three in four crawled sites have an address (worth ~22 on average); 14 keeps an
    // unchecked product below an equally fresh one whose address is already known.
    signals.push({ group: "reach", points: 14, reason: "İletişim henüz taranmadı", salience: 12 });
  } else if (f.contactsError && BLOCKED.test(f.contactsError)) {
    signals.push({ group: "reach", points: Math.max(10, social?.points ?? 0), reason: "Site taramayı engelliyor", salience: 14 });
  } else if (social) {
    signals.push({ group: "reach", ...social, salience: 20 });
  } else {
    signals.push({ group: "reach", points: 0, reason: "İletişim bilgisi yok", salience: 25 });
  }
  return signals;
}

function founder(f: ProductFeatures, now: Date): Signal[] {
  const cues: { points: number; reason?: string }[] = [{ points: 0 }];
  const team = f.ycTeamSize !== null && f.ycTeamSize > 0 ? f.ycTeamSize : null;
  if (f.sources.includes("yc")) {
    // The newest batches list no team size yet; they are a handful of people.
    const batch = batchStart(f.ycBatch);
    const recentBatch = !!batch && now.getTime() - batch.getTime() < 365 * 86_400_000;
    if (team === null) cues.push(recentBatch ? { points: 13, reason: "Erken aşama (YC)" } : { points: 8, reason: "YC şirketi" });
    else if (team <= 3) cues.push({ points: 15, reason: `Küçük ekip (YC, ${team} kişi)` });
    else if (team <= 10) cues.push({ points: 13, reason: `Küçük ekip (YC, ${team} kişi)` });
    else if (team <= 30) cues.push({ points: 6, reason: `YC şirketi (${team} kişi)` });
  }
  if (f.antlerYear !== null) {
    cues.push(
      now.getUTCFullYear() - f.antlerYear <= 1
        ? { points: 13, reason: "Erken aşama (Antler)" }
        : { points: 9, reason: "Antler portföyü" },
    );
  }
  if (f.sources.includes("showhn")) {
    // The poster of a Show HN is the maker; "I built" in the title means one person did it.
    cues.push(f.solo ? { points: 12, reason: "Solo kurucu (Show HN)" } : { points: 10, reason: "Kurucu Show HN'de paylaştı" });
  }
  // Makers submit their own products to these.
  if (["tinylaunch", "fazier", "devhunt"].some((s) => f.sources.includes(s))) cues.push({ points: 9 });
  // Product Hunt makers are who PrLc is for, and Upvera launched there too: a real "us too" opener.
  if (f.sources.includes("producthunt")) cues.push({ points: 12, reason: "Product Hunt lansmanı" });
  if (f.earlyStage) cues.push({ points: 10, reason: "Erken aşama (seed)" });
  const cue = cues.sort((a, b) => b.points - a.points)[0];

  // Size: the strongest of these applies, not their sum.
  const size: { points: number; reason: string }[] = [];
  const domain = productDomain(f.key);
  if (domain && BIG_COMPANY_DOMAINS.has(registrableDomain(domain))) size.push({ points: -60, reason: "Büyük şirket" });
  if (team !== null && team > 100) size.push({ points: -25, reason: `Büyük şirket (YC, ${team} kişi)` });
  else if (team !== null && team > 30) {
    size.push({ points: f.ycStage === "Growth" ? -12 : -8, reason: `Orta ölçek (YC, ${team} kişi)` });
  }
  // A company that keeps hiring has employees and a hiring manager between you and the founder.
  if (f.hiringPosts >= 12) size.push({ points: -25, reason: `Büyük şirket (HN'de ${f.hiringPosts} ilan)` });
  else if (f.hiringPosts >= 5) size.push({ points: -12, reason: `Yerleşik şirket (HN'de ${f.hiringPosts} ilan)` });
  else if (f.hiringPosts >= 2) size.push({ points: -6, reason: "İşe alım yapıyor (HN)" });
  if (f.lateStage) size.push({ points: -15, reason: "Büyük şirket (Series B+ / halka açık)" });
  // First seen long before its latest launch: an established company relaunching, not a new founder.
  if (f.firstSeenYear !== null && now.getUTCFullYear() - f.firstSeenYear >= 5) {
    size.push({ points: -6, reason: `İlk görülme ${f.firstSeenYear}` });
  }
  // A tool on a subdomain (notes.jane.dev, labs.acme.com) is a side project of a person or an existing company.
  if (domain && domain.split(".").length > registrableDomain(domain).split(".").length && !APP_SUBDOMAIN.test(domain)) {
    size.push({ points: -4, reason: "Alt alan adında proje" });
  }
  const worst = size.sort((a, b) => a.points - b.points)[0];
  // "Small team" next to "big company" would contradict itself; the size wins.
  const signals: Signal[] = [
    { group: "founder", points: cue.points, reason: worst && worst.points <= -20 ? undefined : cue.reason, salience: cue.points },
  ];
  if (worst) signals.push({ group: "founder", points: worst.points, reason: worst.reason, salience: -worst.points + 5 });
  return signals;
}

function activity(f: ProductFeatures): Signal[] {
  const signals: Signal[] = [];
  const platforms = LAUNCH_PLATFORMS.filter((s) => f.sources.includes(s)).length;
  if (platforms >= 3) signals.push({ group: "activity", points: 8, reason: `${platforms} platformda lansman`, salience: 8 });
  else if (platforms === 2) signals.push({ group: "activity", points: 5, reason: "2 platformda lansman", salience: 5 });

  const p = f.bestPct ?? 0;
  const traction = p >= 0.97 ? 7 : p >= 0.9 ? 5 : p >= 0.75 ? 3 : p >= 0.5 ? 1 : 0;
  if (traction > 0) {
    const reason =
      f.hnPoints !== null && f.hnPoints >= 50
        ? `HN'de ${f.hnPoints} puan`
        : p >= 0.9 && f.bestSource
          ? TRACTION_LABEL[f.bestSource]
          : undefined;
    signals.push({ group: "activity", points: traction, reason, salience: traction });
  }

  // A live site with a logo and a description is a product someone maintains.
  const site = !f.checked ? 2 : f.contactsError ? 0 : (f.hasLogo ? 2.5 : 0) + (f.hasDescription ? 2.5 : 0);
  if (site > 0) signals.push({ group: "activity", points: site, salience: 0 });
  // Charging money means the maker runs it as a business, not a weekend project.
  if (f.paid || f.hasPricing) signals.push({ group: "activity", points: 3, reason: "Ücretli plan var", salience: 3 });
  return signals;
}

/**
 * Outreach states, worst first. Written-to products drop to the bottom whatever else they have (`cap`);
 * ones only added to a campaign lose enough not to be picked again for another.
 */
const OUTREACH_STATES: Record<string, { cap?: number; points?: number; reason: string }> = {
  not_interested: { cap: 0, reason: "İlgilenmedi" },
  skip: { cap: 0, reason: "Atlandı" },
  replied: { cap: 5, reason: "Zaten yanıt verdi" },
  contacted: { cap: 5, reason: "Daha önce yazıldı" },
  // Another address may still work.
  bounced: { cap: 10, reason: "E-posta geri döndü" },
  queued: { points: -40, reason: "Kampanyada sırada" },
  new: { points: -40, reason: "Bir kampanyaya eklendi" },
};

function penalties(f: ProductFeatures): Signal[] {
  const signals: Signal[] = [];
  if (f.contactsError && !BLOCKED.test(f.contactsError)) {
    signals.push({ group: "penalty", points: -25, reason: "Site yanıt vermiyor", salience: 30 });
  }
  return signals;
}

/** The worst outreach state across campaigns, counting the old single-campaign products.status too. */
function outreachState(f: ProductFeatures) {
  const states = [...f.outreachStatuses, ...(f.status !== "new" ? [f.status] : [])];
  return Object.keys(OUTREACH_STATES)
    .filter((state) => states.includes(state))
    .map((state) => OUTREACH_STATES[state])[0];
}

export function scoreProduct(f: ProductFeatures, now: Date): ScoreResult {
  const signals = [recency(f, now), ...reach(f), ...founder(f, now), ...activity(f), ...penalties(f)];
  const state = outreachState(f);
  if (state) signals.push({ group: "penalty", points: state.points ?? 0, reason: state.reason, salience: 100 });
  const sum = (group: Group) => signals.filter((s) => s.group === group).reduce((total, s) => total + s.points, 0);
  const total =
    sum("recency") +
    sum("reach") +
    Math.min(sum("founder"), WEIGHTS.founder) +
    Math.min(sum("activity"), WEIGHTS.activity) +
    sum("penalty");
  const capped = Math.min(total, state?.cap ?? 100);
  const score = Math.round(Math.min(100, Math.max(0, capped)) * 10) / 10;
  const reasons = signals
    .filter((s): s is Signal & { reason: string } => !!s.reason)
    .sort((a, b) => b.salience - a.salience)
    .map((s) => s.reason)
    .filter((reason, i, all) => all.indexOf(reason) === i)
    .slice(0, 4);
  return { score, reasons, signals };
}
