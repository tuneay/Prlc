import { cookies } from "next/headers";
import { CAMPAIGN_COOKIE, isOutreachStatus, type OutreachStatus } from "./campaigns";
import { sql } from "./db";

export const SOURCES = {
  producthunt: "Product Hunt",
  showhn: "Show HN",
  yc: "YC",
  hnhiring: "HN Hiring",
  tinylaunch: "TinyLaunch",
  fazier: "Fazier",
  devhunt: "DevHunt",
  antler: "Antler",
} as const;
export type SourceKey = keyof typeof SOURCES;

/** List filters on the current campaign's outreach, besides the plain statuses. */
export const STATUS_FILTERS = {
  uncontacted: "Henüz yazılmadı",
  in: "Kampanyadakiler",
  out: "Kampanyada değil",
} as const;

export type Filters = {
  q?: string;
  source?: string;
  contact?: string;
  /** An outreach status, or a key of STATUS_FILTERS. */
  status?: string;
  days?: string;
  sort?: "priority";
  /** "next": queued startups with an email, the ones to write to next. */
  view?: "next";
  page?: number;
};

export const PAGE_SIZE = 50;

/** Reads list filters from search params, dropping anything unknown. */
export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  const status = one("status");
  return {
    q: one("q"),
    source: one("source") && one("source")! in SOURCES ? one("source") : undefined,
    contact: ["email", "any", "none", "unchecked"].includes(one("contact") ?? "") ? one("contact") : undefined,
    status: status && (isOutreachStatus(status) || status in STATUS_FILTERS) ? status : undefined,
    days: /^\d+$/.test(one("days") ?? "") ? one("days") : undefined,
    sort: one("sort") === "priority" ? "priority" : undefined,
    view: one("view") === "next" ? "next" : undefined,
    page: Math.max(1, Number(one("page")) || 1),
  };
}

// The address the panel offers for a product: one on the product's own domain first, else the first found.
const defaultEmailOf = sql`
  (select c.value from contacts c where c.product_id = p.id and c.kind = 'email'
   order by (c.value like '%@' || split_part(p.key, '/', 1)) desc, c.id limit 1)
`;

/** Products with their outreach row in the campaign (o) and their emails (e). */
function from(campaignId: number | null) {
  return sql`
    from products p
    left join outreach o on o.product_id = p.id and o.campaign_id = ${campaignId ?? 0}
    left join lateral (
      select
        (array_agg(c.value order by (c.value like '%@' || split_part(p.key, '/', 1)) desc, c.id))[1] as email,
        count(*)::int as email_count
      from contacts c where c.product_id = p.id and c.kind = 'email'
    ) e on true
  `;
}

// The address outreach would go to: the one picked for this campaign, else the default.
const chosenEmail = sql`coalesce(o.contact_email, e.email)`;

function where(f: Filters) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  const status = f.view === "next" ? "queued" : f.status;
  return sql`
    where not exists (select 1 from suppressions s where s.email = lower(${chosenEmail}))
    ${q ? sql`and (p.name ilike ${q} or p.tagline ilike ${q} or p.description ilike ${q} or p.key ilike ${q})` : sql``}
    ${f.source ? sql`and exists (select 1 from launches l where l.product_id = p.id and l.source = ${f.source})` : sql``}
    ${f.days ? sql`and p.launched_at >= now() - make_interval(days => ${Number(f.days)})` : sql``}
    ${
      status === "uncontacted"
        ? sql`and (o.id is null or o.status = 'new')`
        : status === "in"
          ? sql`and o.id is not null`
          : status === "out"
            ? sql`and o.id is null`
            : status
              ? sql`and o.status = ${status}`
              : sql``
    }
    ${f.view === "next" ? sql`and ${chosenEmail} is not null` : sql``}
    ${
      f.contact === "email"
        ? sql`and e.email is not null`
        : f.contact === "any"
          ? sql`and exists (select 1 from contacts c where c.product_id = p.id)`
          : f.contact === "none"
            ? sql`and p.contacts_checked_at is not null and not exists (select 1 from contacts c where c.product_id = p.id)`
            : f.contact === "unchecked"
              ? sql`and p.contacts_checked_at is null`
              : sql``
    }
  `;
}

function orderBy(f: Filters) {
  if (f.view === "next") return sql`order by p.priority_score desc nulls last, o.updated_at, p.id`;
  if (f.sort === "priority") return sql`order by p.priority_score desc nulls last, p.launched_at desc nulls last, p.id desc`;
  return sql`order by p.launched_at desc nulls last, p.id desc`;
}

export type ProductRow = {
  id: number;
  name: string;
  tagline: string | null;
  description: string | null;
  logo_url: string | null;
  website: string;
  key: string;
  launched_at: Date | null;
  contacts_checked_at: Date | null;
  priority_score: number | null;
  priority_reasons: string[];
  sources: SourceKey[];
  /** The address outreach would use in this campaign. */
  email: string | null;
  email_count: number;
  socials: string[];
  score: number | null;
  outreach_id: number | null;
  outreach_status: OutreachStatus | null;
};

export async function listProducts(f: Filters, campaignId: number | null): Promise<{ rows: ProductRow[]; total: number }> {
  const offset = ((f.page ?? 1) - 1) * PAGE_SIZE;
  const [rows, [{ total }]] = await Promise.all([
    sql<ProductRow[]>`
      select p.id::int as id, p.name, p.tagline, p.description, p.logo_url, p.website, p.key, p.launched_at,
        p.contacts_checked_at, p.priority_score, p.priority_reasons,
        (select array_agg(distinct l.source) from launches l where l.product_id = p.id) as sources,
        (select max(l.score) from launches l where l.product_id = p.id) as score,
        ${chosenEmail} as email, coalesce(e.email_count, 0) as email_count,
        coalesce((select array_agg(distinct c.kind) from contacts c
                  where c.product_id = p.id and c.kind not in ('email', 'website')), '{}') as socials,
        o.id::int as outreach_id, o.status as outreach_status
      ${from(campaignId)}
      ${where(f)}
      ${orderBy(f)}
      limit ${PAGE_SIZE} offset ${offset}
    `,
    sql<{ total: number }[]>`select count(*)::int as total ${from(campaignId)} ${where(f)}`,
  ]);
  return { rows, total };
}

/** Ids of every product the filters match, up to `limit`; for adding a whole filtered list to a campaign. */
export async function filteredProductIds(f: Filters, campaignId: number, limit: number) {
  const rows = await sql<{ id: number }[]>`
    select p.id::int as id ${from(campaignId)} ${where(f)} ${orderBy(f)} limit ${limit}
  `;
  return rows.map((r) => r.id);
}

export async function exportProducts(f: Filters, campaignId: number | null) {
  return sql<
    {
      name: string;
      tagline: string | null;
      description: string | null;
      website: string;
      launched_at: Date | null;
      sources: string;
      status: string | null;
      contact_email: string | null;
      first_name: string | null;
      notes: string | null;
      next_step_at: Date | null;
      last_contacted_at: Date | null;
      replied_at: Date | null;
      priority_score: number | null;
      priority_reasons: string;
      emails: string | null;
      x: string | null;
      linkedin: string | null;
    }[]
  >`
    select p.name, p.tagline, p.description, p.website, p.launched_at,
      (select string_agg(distinct l.source, ' ') from launches l where l.product_id = p.id) as sources,
      o.status, ${chosenEmail} as contact_email, o.first_name, o.notes, o.next_step_at, o.last_contacted_at,
      o.replied_at, p.priority_score, array_to_string(p.priority_reasons, '; ') as priority_reasons,
      (select string_agg(c.value, ' ' order by c.id) from contacts c where c.product_id = p.id and c.kind = 'email') as emails,
      (select min(c.value) from contacts c where c.product_id = p.id and c.kind = 'x') as x,
      (select min(c.value) from contacts c where c.product_id = p.id and c.kind = 'linkedin') as linkedin
    ${from(campaignId)}
    ${where(f)}
    ${orderBy(f)}
  `;
}

export async function getSummary() {
  const [summary] = await sql<
    { products: number; with_email: number; checked: number; last_run: Date | null }[]
  >`
    select
      (select count(*)::int from products) as products,
      (select count(distinct product_id)::int from contacts where kind = 'email') as with_email,
      (select count(*)::int from products where contacts_checked_at is not null) as checked,
      (select max(finished_at) from runs where error is null) as last_run
  `;
  return summary;
}

export async function getProduct(id: number) {
  const [product] = await sql<
    {
      id: number;
      name: string;
      tagline: string | null;
      description: string | null;
      logo_url: string | null;
      website: string;
      key: string;
      launched_at: Date | null;
      contacts_checked_at: Date | null;
      contacts_error: string | null;
      priority_score: number | null;
      priority_reasons: string[];
      default_email: string | null;
    }[]
  >`
    select p.id::int as id, p.name, p.tagline, p.description, p.logo_url, p.website, p.key, p.launched_at,
      p.contacts_checked_at, p.contacts_error, p.priority_score, p.priority_reasons,
      ${defaultEmailOf} as default_email
    from products p where p.id = ${id}
  `;
  if (!product) return null;

  const [launches, contacts] = await Promise.all([
    sql<
      {
        id: number;
        source: SourceKey;
        name: string;
        tagline: string | null;
        url: string | null;
        website: string | null;
        author: string | null;
        score: number | null;
        categories: string[];
        launched_at: Date | null;
      }[]
    >`select * from launches where product_id = ${id} order by launched_at desc nulls last`,
    sql<{ id: number; kind: string; value: string; found_on: string | null }[]>`
      select id, kind, value, found_on from contacts where product_id = ${id}
      order by case kind when 'email' then 0 when 'website' then 1 else 2 end, kind, id
    `,
  ]);
  return { ...product, launches, contacts };
}

// Campaigns

export type Campaign = {
  id: number;
  name: string;
  website: string | null;
  pitch: string | null;
  sender_name: string | null;
  archived_at: Date | null;
  created_at: Date;
};

export async function listCampaigns({ archived = false } = {}) {
  return sql<Campaign[]>`
    select id::int as id, name, website, pitch, sender_name, archived_at, created_at from campaigns
    ${archived ? sql`` : sql`where archived_at is null`}
    order by archived_at nulls first, id
  `;
}

export async function getCampaign(id: number) {
  const [campaign] = await sql<Campaign[]>`
    select id::int as id, name, website, pitch, sender_name, archived_at, created_at from campaigns where id = ${id}
  `;
  return campaign ?? null;
}

/** The campaign picked in the header (a cookie), else the oldest active one. Null when there are none. */
export async function getCurrentCampaign(): Promise<Campaign | null> {
  const id = Number((await cookies()).get(CAMPAIGN_COOKIE)?.value);
  const campaigns = await listCampaigns();
  return campaigns.find((c) => c.id === id) ?? campaigns[0] ?? null;
}

/** Outreach rows per status, for every campaign. */
export async function campaignCounts() {
  const rows = await sql<{ campaign_id: number; status: OutreachStatus; count: number }[]>`
    select campaign_id::int as campaign_id, status, count(*)::int as count from outreach group by 1, 2
  `;
  const counts = new Map<number, Partial<Record<OutreachStatus, number>> & { total: number }>();
  for (const r of rows) {
    const c = counts.get(r.campaign_id) ?? { total: 0 };
    c[r.status] = r.count;
    c.total += r.count;
    counts.set(r.campaign_id, c);
  }
  return counts;
}

/** Queued startups with an address that isn't suppressed: the "next to contact" view. */
export async function countNextToContact(campaignId: number) {
  const [{ count }] = await sql<{ count: number }[]>`
    select count(*)::int as count from outreach o join products p on p.id = o.product_id
    where o.campaign_id = ${campaignId} and o.status = 'queued'
      and coalesce(o.contact_email, ${defaultEmailOf}) is not null
      and not exists (select 1 from suppressions s where s.email = lower(coalesce(o.contact_email, ${defaultEmailOf})))
  `;
  return count;
}

export type ProductOutreach = {
  id: number;
  campaign_id: number;
  campaign: string;
  campaign_archived: boolean;
  status: OutreachStatus;
  contact_email: string | null;
  first_name: string | null;
  notes: string | null;
  next_step_at: Date | null;
  last_contacted_at: Date | null;
  replied_at: Date | null;
  updated_at: Date;
  messages: number;
};

/** The product's outreach rows in every campaign. */
export async function getProductOutreach(productId: number) {
  return sql<ProductOutreach[]>`
    select o.id::int as id, o.campaign_id::int as campaign_id, c.name as campaign, c.archived_at is not null as campaign_archived, o.status,
      o.contact_email, o.first_name, o.notes, o.next_step_at, o.last_contacted_at, o.replied_at, o.updated_at,
      (select count(*)::int from messages m where m.outreach_id = o.id) as messages
    from outreach o join campaigns c on c.id = o.campaign_id
    where o.product_id = ${productId}
    order by c.archived_at nulls first, c.id
  `;
}

/** Which of these addresses must not be emailed again, and why. */
export async function getSuppressions(emails: string[]) {
  if (emails.length === 0) return new Map<string, string>();
  const rows = await sql<{ email: string; reason: string }[]>`
    select email, reason from suppressions where email in ${sql(emails.map((e) => e.toLowerCase()))}
  `;
  return new Map(rows.map((r) => [r.email, r.reason]));
}

// Templates

export type Template = {
  id: number;
  campaign_id: number;
  name: string;
  step: number;
  subject: string;
  body: string;
};

export async function listTemplates(campaignId: number) {
  return sql<Template[]>`
    select id::int as id, campaign_id::int as campaign_id, name, step, subject, body from templates
    where campaign_id = ${campaignId} order by step, id
  `;
}

export type SampleRow = {
  /** Outreach id, or null for a product that isn't in the campaign yet. */
  outreach_id: number | null;
  product_id: number;
  product: string;
  contact_email: string | null;
  first_name: string | null;
  notes: string | null;
};

/**
 * Real rows to preview templates with: the campaign's outreach rows, those with a note first. A campaign
 * with no rows yet borrows recent products that have an email.
 */
export async function getSampleRows(campaignId: number, limit = 40): Promise<SampleRow[]> {
  const rows = await sql<SampleRow[]>`
    select o.id::int as outreach_id, p.id::int as product_id, p.name as product,
      coalesce(o.contact_email, ${defaultEmailOf}) as contact_email, o.first_name, o.notes
    from outreach o join products p on p.id = o.product_id
    where o.campaign_id = ${campaignId}
    order by (o.notes is not null) desc, o.updated_at desc
    limit ${limit}
  `;
  if (rows.length > 0) return rows;
  return sql<SampleRow[]>`
    select null::int as outreach_id, p.id::int as product_id, p.name as product,
      ${defaultEmailOf} as contact_email, null::text as first_name, null::text as notes
    from products p
    where exists (select 1 from contacts c where c.product_id = p.id and c.kind = 'email')
    order by p.launched_at desc nulls last
    limit ${limit}
  `;
}
