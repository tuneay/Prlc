import type { NextRequest } from "next/server";
import { exportProducts, parseFilters } from "@/lib/queries";

const COLUMNS = ["name", "tagline", "description", "website", "launched_at", "status", "sources", "emails", "x", "linkedin"] as const;

function cell(value: unknown): string {
  if (value == null) return "";
  const text = value instanceof Date ? value.toISOString().slice(0, 10) : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The current list (same filters as the page, all pages) as CSV. */
export async function GET(request: NextRequest) {
  const filters = parseFilters(Object.fromEntries(request.nextUrl.searchParams));
  const rows = await exportProducts(filters);
  const csv = [COLUMNS.join(","), ...rows.map((row) => COLUMNS.map((c) => cell(row[c])).join(","))].join("\n");
  return new Response(`﻿${csv}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="prlc-${filters.source ?? "all"}.csv"`,
    },
  });
}
