import type { NextRequest } from "next/server";
import { exportProducts, getCurrentCampaign, parseFilters } from "@/lib/queries";

const COLUMNS = [
  "name",
  "tagline",
  "description",
  "website",
  "launched_at",
  "sources",
  "status",
  "contact_email",
  "first_name",
  "notes",
  "next_step_at",
  "last_contacted_at",
  "replied_at",
  "priority_score",
  "priority_reasons",
  "emails",
  "x",
  "linkedin",
] as const;

function cell(value: unknown): string {
  if (value == null) return "";
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

const slug = (name: string) =>
  name
    .replace(/ı/g, "i")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-") || "campaign";

/** The current list (same filters as the page, all pages) as CSV, with the current campaign's outreach columns. */
export async function GET(request: NextRequest) {
  const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams));
  const campaign = await getCurrentCampaign();
  const rows = await exportProducts(filters, campaign?.id ?? null);
  const csv = [COLUMNS.join(","), ...rows.map((row) => COLUMNS.map((c) => cell(row[c])).join(","))].join("\n");
  const name = [campaign ? slug(campaign.name) : "prlc", filters.view, filters.status, filters.source]
    .filter(Boolean)
    .join("-");
  return new Response(`﻿${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}.csv"`,
    },
  });
}
