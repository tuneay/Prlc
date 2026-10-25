import type { OutreachStatus } from "@/lib/campaigns";
import { sql } from "@/lib/db";

// Which startup an email address belongs to: an address PrLc found on the product's site or used in outreach,
// else an address on the product's own domain. Shared mail providers never match by domain.

const FREE_MAIL = new Set(
  (
    "gmail.com googlemail.com outlook.com hotmail.com live.com msn.com yahoo.com ymail.com icloud.com me.com mac.com " +
    "aol.com proton.me protonmail.com pm.me gmx.com gmx.de gmx.net web.de yandex.com yandex.ru yandex.com.tr mail.ru " +
    "zoho.com zohomail.com fastmail.com hey.com tutanota.com tuta.io qq.com 163.com 126.com naver.com " +
    "hotmail.co.uk yahoo.co.uk hotmail.fr yahoo.fr outlook.fr hotmail.de outlook.de yahoo.de libero.it orange.fr " +
    "free.fr laposte.net wp.pl o2.pl seznam.cz rambler.ru inbox.ru list.ru bk.ru ukr.net mynet.com windowslive.com"
  ).split(" "),
);

export type ProductLink = {
  product_id: number;
  product: string;
  outreach: { id: number; campaign: string; status: OutreachStatus }[];
};

/** Startups for the given addresses (lowercase). Addresses on `ownDomains` (the user's mailboxes) are skipped. */
export async function linkAddresses(addresses: string[], ownDomains: string[] = []): Promise<Map<string, ProductLink>> {
  const own = new Set(ownDomains.map((d) => d.toLowerCase()));
  const emails = [...new Set(addresses.map((a) => a.toLowerCase()))].filter((a) => !own.has(a.split("@")[1] ?? ""));
  const result = new Map<string, ProductLink>();
  if (emails.length === 0) return result;
  const domains = [...new Set(emails.map((e) => e.split("@")[1]).filter((d) => d && !FREE_MAIL.has(d)))];

  const [byContact, byOutreach, byDomain] = await Promise.all([
    sql<{ email: string; product_id: number }[]>`
      select distinct on (lower(value)) lower(value) as email, product_id::int as product_id from contacts
      where kind = 'email' and lower(value) in ${sql(emails)} order by lower(value), id
    `,
    sql<{ email: string; product_id: number }[]>`
      select distinct on (lower(contact_email)) lower(contact_email) as email, product_id::int as product_id from outreach
      where lower(contact_email) in ${sql(emails)} order by lower(contact_email), updated_at desc
    `,
    domains.length
      ? sql<{ key: string; product_id: number }[]>`select key, id::int as product_id from products where key in ${sql(domains)}`
      : Promise.resolve([]),
  ]);

  const productOf = new Map<string, number>();
  for (const r of byDomain) for (const e of emails) if (e.endsWith(`@${r.key}`)) productOf.set(e, r.product_id);
  for (const r of [...byOutreach, ...byContact]) productOf.set(r.email, r.product_id);
  const ids = [...new Set(productOf.values())];
  if (ids.length === 0) return result;

  const rows = await sql<{ product_id: number; product: string; outreach_id: number | null; campaign: string | null; status: OutreachStatus | null }[]>`
    select p.id::int as product_id, p.name as product, o.id::int as outreach_id, c.name as campaign, o.status
    from products p
    left join outreach o on o.product_id = p.id
    left join campaigns c on c.id = o.campaign_id and c.archived_at is null
    where p.id in ${sql(ids)}
    order by p.id, c.id
  `;
  const products = new Map<number, ProductLink>();
  for (const r of rows) {
    const link = products.get(r.product_id) ?? { product_id: r.product_id, product: r.product, outreach: [] };
    if (r.outreach_id && r.campaign && r.status) link.outreach.push({ id: r.outreach_id, campaign: r.campaign, status: r.status });
    products.set(r.product_id, link);
  }
  for (const [email, id] of productOf) result.set(email, products.get(id)!);
  return result;
}

/** The outreach thread an email belongs to, through any Message-ID PrLc sent or stored for it. */
export async function outreachOfMessageIds(ids: string[]) {
  if (ids.length === 0) return null;
  const [row] = await sql<{ outreach_id: number; incoming_id: number | null }[]>`
    select m.outreach_id::int as outreach_id,
      (select i.id::int from messages i where i.outreach_id = m.outreach_id and i.direction = 'in'
       and i.message_id in ${sql(ids)} order by i.id desc limit 1) as incoming_id
    from messages m where m.message_id in ${sql(ids)}
    order by m.id desc limit 1
  `;
  return row ?? null;
}
