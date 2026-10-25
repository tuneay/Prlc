"use server";

import { refresh } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { CAMPAIGN_COOKIE, isOutreachStatus, MAX_FILTERED_ADD } from "@/lib/campaigns";
import { sql } from "@/lib/db";
import { filteredProductIds, parseFilters } from "@/lib/queries";

// PrLc runs locally for one person, so these actions have no auth check.
// Add one before deploying it anywhere reachable.

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim() || null;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function rememberCampaign(id: number) {
  (await cookies()).set(CAMPAIGN_COOKIE, String(id), { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true });
}

/** Switches the campaign the panel shows. Setting the cookie re-renders the current page. */
export async function selectCampaign(id: number) {
  await rememberCampaign(id);
}

function campaignFields(formData: FormData) {
  const name = text(formData, "name");
  if (!name) throw new Error("Kampanya adı boş olamaz.");
  return {
    name,
    website: text(formData, "website"),
    pitch: text(formData, "pitch"),
    sender_name: text(formData, "sender_name"),
  };
}

export async function createCampaign(formData: FormData) {
  const fields = campaignFields(formData);
  const [{ id }] = await sql<{ id: number }[]>`insert into campaigns ${sql(fields)} returning id::int as id`;
  await rememberCampaign(id);
  redirect(`/campaigns/${id}`);
}

export async function updateCampaign(id: number, formData: FormData) {
  const fields = campaignFields(formData);
  await sql`update campaigns set ${sql(fields)} where id = ${id}`;
  refresh();
}

export async function setCampaignArchived(id: number, archived: boolean) {
  await sql`update campaigns set archived_at = ${archived ? sql`now()` : null} where id = ${id}`;
  refresh();
}

// Outreach

/** The product's row in the campaign, from the detail page's form. Creates it on first save. */
export async function saveOutreach(campaignId: number, productId: number, formData: FormData) {
  const status = String(formData.get("status") ?? "new");
  if (!isOutreachStatus(status)) throw new Error(`Unknown status: ${status}`);
  const picked = String(formData.get("contact_email") ?? "");
  const email = picked === "custom" ? text(formData, "custom_email") : picked || null;
  if (email && !EMAIL_RE.test(email)) throw new Error(`Geçersiz e-posta adresi: ${email}`);
  const nextStep = text(formData, "next_step_at");
  const row = {
    campaign_id: campaignId,
    product_id: productId,
    status,
    contact_email: email,
    first_name: text(formData, "first_name"),
    notes: text(formData, "notes"),
    next_step_at: nextStep ? new Date(`${nextStep}T09:00:00`) : null,
  };
  await sql`
    insert into outreach ${sql(row)}
    on conflict (campaign_id, product_id) do update set
      status = excluded.status, contact_email = excluded.contact_email, first_name = excluded.first_name,
      notes = excluded.notes, next_step_at = excluded.next_step_at
  `;
  // Statuses set by hand still date the step, unless the mail code already did.
  await sql`
    update outreach set
      last_contacted_at = case when status in ('contacted', 'replied') then coalesce(last_contacted_at, now())
                          else last_contacted_at end,
      replied_at = case when status = 'replied' then coalesce(replied_at, now()) else replied_at end
    where campaign_id = ${campaignId} and product_id = ${productId}
  `;
  refresh();
}

// Rows that bulk changes may overwrite or delete: nothing has happened on them yet.
const UNTOUCHED = ["new", "queued", "skip"];

/**
 * Bulk changes from the list. `op` is add (status new), queue, skip or remove, applied to the checked rows
 * (`ids`). With an ":all" suffix ("add:all") it applies to every product the list's filters (`filters`, a
 * query string) match instead. Rows that already went further (contacted, replied…) are left alone.
 */
export async function bulkOutreach(campaignId: number, formData: FormData) {
  const [op, scope] = String(formData.get("op") ?? "").split(":");
  let ids = formData.getAll("ids").map(Number).filter(Number.isInteger);
  if (scope === "all") {
    const filters = parseFilters(Object.fromEntries(new URLSearchParams(String(formData.get("filters") ?? ""))));
    ids = await filteredProductIds({ ...filters, page: undefined }, campaignId, MAX_FILTERED_ADD + 1);
    if (ids.length > MAX_FILTERED_ADD) throw new Error(`En fazla ${MAX_FILTERED_ADD} girişim birden eklenebilir.`);
  }
  if (ids.length === 0) return;

  if (op === "remove") {
    // Never drops a row with mail on it; that history belongs to the campaign.
    await sql`
      delete from outreach o
      where o.campaign_id = ${campaignId} and o.product_id in ${sql(ids)} and o.status in ${sql(UNTOUCHED)}
        and not exists (select 1 from messages m where m.outreach_id = o.id)
    `;
  } else {
    const status = { add: "new", queue: "queued", skip: "skip" }[op];
    if (!status) throw new Error(`Unknown bulk operation: ${op}`);
    await sql`
      insert into outreach (campaign_id, product_id, status, contact_email)
      select ${campaignId}, p.id, ${status},
        (select c.value from contacts c where c.product_id = p.id and c.kind = 'email'
         order by (c.value like '%@' || split_part(p.key, '/', 1)) desc, c.id limit 1)
      from products p where p.id in ${sql(ids)}
      on conflict (campaign_id, product_id) do update set status = excluded.status
        where ${status === "new" ? sql`false` : sql`outreach.status in ${sql(UNTOUCHED)}`}
    `;
  }
  refresh();
}

export async function removeFromCampaign(campaignId: number, productId: number) {
  await sql`
    delete from outreach o
    where o.campaign_id = ${campaignId} and o.product_id = ${productId}
      and not exists (select 1 from messages m where m.outreach_id = o.id)
  `;
  refresh();
}

// Templates

export async function saveTemplate(campaignId: number, templateId: number | null, formData: FormData) {
  const step = Number(formData.get("step"));
  const fields = {
    name: text(formData, "name") ?? `Adım ${step}`,
    step,
    subject: text(formData, "subject"),
    body: String(formData.get("body") ?? "").trim(),
  };
  if (![1, 2, 3].includes(step)) throw new Error(`Step must be 1–3, got ${step}`);
  if (!fields.subject || !fields.body) throw new Error("Konu ve metin boş olamaz.");
  if (templateId) {
    await sql`update templates set ${sql(fields)} where id = ${templateId} and campaign_id = ${campaignId}`;
  } else {
    await sql`insert into templates ${sql({ ...fields, campaign_id: campaignId })}`;
  }
  refresh();
}

export async function deleteTemplate(templateId: number) {
  await sql`delete from templates where id = ${templateId}`;
  refresh();
}
