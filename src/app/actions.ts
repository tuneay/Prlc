"use server";

import { refresh } from "next/cache";
import { sql } from "@/lib/db";
import { STATUSES } from "@/lib/queries";

// PrLc runs locally for one person, so these actions have no auth check.
// Add one before deploying it anywhere reachable.
export async function updateProduct(id: number, formData: FormData) {
  const status = String(formData.get("status") ?? "");
  const notes = String(formData.get("notes") ?? "").trim();
  if (!(status in STATUSES)) throw new Error(`Unknown status: ${status}`);
  await sql`update products set status = ${status}, notes = ${notes || null} where id = ${id}`;
  refresh();
}
