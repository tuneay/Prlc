"use client";

import { useTransition } from "react";
import { selectCampaign } from "@/app/actions";

/** The header's campaign picker. The choice is kept in a cookie, so every page follows it. */
export function CampaignSwitcher({
  campaigns,
  currentId,
}: {
  campaigns: { id: number; name: string }[];
  currentId: number;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <select
      aria-label="Kampanya"
      value={currentId}
      disabled={pending}
      onChange={(e) => {
        const id = Number(e.currentTarget.value);
        startTransition(() => selectCampaign(id));
      }}
      className="rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm font-medium disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950"
    >
      {campaigns.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  );
}
