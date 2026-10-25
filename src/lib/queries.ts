import { sql } from "./db";

export const STATUSES = {
  new: "Yeni",
  contacted: "Mail atıldı",
  replied: "Yanıt geldi",
  not_interested: "İlgilenmiyor",
  skip: "Atlandı",
} as const;
export type Status = keyof typeof STATUSES;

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

export type Filters = {
  q?: string;
  source?: string;
  contact?: string;
  status?: string;
  days?: string;
  page?: number;
};

export const PAGE_SIZE = 50;

/** Reads list filters from search params, dropping anything unknown. */
export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const one = (key: string) => {
    const value = params[key];
    return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
  };
  return {
    q: one("q"),
    source: one("source") && one("source")! in SOURCES ? one("source") : undefined,
    contact: ["email", "any", "none", "unchecked"].includes(one("contact") ?? "") ? one("contact") : undefined,
    status: one("status") && one("status")! in STATUSES ? one("status") : undefined,
    days: /^\d+$/.test(one("days") ?? "") ? one("days") : undefined,
    page: Math.max(1, Number(one("page")) || 1),
  };
}

function where(f: Filters) {
  const q = f.q ? `%${f.q.replace(/[%_\\]/g, "\\$&")}%` : null;
  return sql`
    where true
    ${q ? sql`and (p.name ilike ${q} or p.tagline ilike ${q} or p.description ilike ${q} or p.key ilike ${q})` : sql``}
    ${f.source ? sql`and exists (select 1 from launches l where l.product_id = p.id and l.source = ${f.source})` : sql``}
    ${f.status ? sql`and p.status = ${f.status}` : sql``}
    ${f.days ? sql`and p.launched_at >= now() - make_interval(days => ${Number(f.days)})` : sql``}
    ${
      f.contact === "email"
        ? sql`and exists (select 1 from contacts c where c.product_id = p.id and c.kind = 'email')`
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

export type ProductRow = {
  id: number;
  name: string;
  tagline: string | null;
  description: string | null;
  logo_url: string | null;
  website: string;
  key: string;
  launched_at: Date | null;
  status: Status;
  contacts_checked_at: Date | null;
  sources: SourceKey[];
  email: string | null;
  email_count: number;
  socials: string[];
  score: number | null;
};

export async function listProducts(f: Filters): Promise<{ rows: ProductRow[]; total: number }> {
  const offset = ((f.page ?? 1) - 1) * PAGE_SIZE;
  const [rows, [{ total }]] = await Promise.all([
    sql<ProductRow[]>`
      select p.id, p.name, p.tagline, p.description, p.logo_url, p.website, p.key, p.launched_at, p.status,
        p.contacts_checked_at,
        (select array_agg(distinct l.source) from launches l where l.product_id = p.id) as sources,
        (select max(l.score) from launches l where l.product_id = p.id) as score,
        e.email, e.email_count,
        coalesce((select array_agg(distinct c.kind) from contacts c
                  where c.product_id = p.id and c.kind not in ('email', 'website')), '{}') as socials
      from products p
      left join lateral (
        select
          -- Prefer an address on the product's own domain.
          (array_agg(c.value order by (c.value like '%@' || split_part(p.key, '/', 1)) desc, c.id))[1] as email,
          count(*)::int as email_count
        from contacts c where c.product_id = p.id and c.kind = 'email'
      ) e on true
      ${where(f)}
      order by p.launched_at desc nulls last, p.id desc
      limit ${PAGE_SIZE} offset ${offset}
    `,
    sql<{ total: number }[]>`select count(*)::int as total from products p ${where(f)}`,
  ]);
  return { rows, total };
}

export async function exportProducts(f: Filters) {
  return sql<
    {
      name: string;
      tagline: string | null;
      description: string | null;
      website: string;
      launched_at: Date | null;
      status: string;
      sources: string;
      emails: string | null;
      x: string | null;
      linkedin: string | null;
    }[]
  >`
    select p.name, p.tagline, p.description, p.website, p.launched_at, p.status,
      (select string_agg(distinct l.source, ' ') from launches l where l.product_id = p.id) as sources,
      (select string_agg(c.value, ' ' order by c.id) from contacts c where c.product_id = p.id and c.kind = 'email') as emails,
      (select min(c.value) from contacts c where c.product_id = p.id and c.kind = 'x') as x,
      (select min(c.value) from contacts c where c.product_id = p.id and c.kind = 'linkedin') as linkedin
    from products p
    ${where(f)}
    order by p.launched_at desc nulls last, p.id desc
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
      status: Status;
      notes: string | null;
      contacts_checked_at: Date | null;
      contacts_error: string | null;
    }[]
  >`select * from products where id = ${id}`;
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
