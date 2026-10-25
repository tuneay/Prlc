const inputClass =
  "w-full rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 text-sm font-normal text-zinc-900 dark:border-zinc-700 dark:text-zinc-100";
const labelClass = "flex flex-col gap-1 text-xs font-medium text-zinc-500";

/** The campaign form's fields, shared by "new campaign" and the campaign page. */
export function CampaignFields({
  campaign,
}: {
  campaign?: { name: string; website: string | null; pitch: string | null; sender_name: string | null };
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <label className={labelClass}>
        Ad
        <input name="name" required defaultValue={campaign?.name} placeholder="Upvera" className={inputClass} />
      </label>
      <label className={labelClass}>
        Site
        <input
          name="website"
          type="url"
          defaultValue={campaign?.website ?? ""}
          placeholder="https://upvera.co"
          className={inputClass}
        />
      </label>
      <label className={labelClass}>
        Gönderen adı <span className="font-mono font-normal">{"{{sender_name}}"}</span>
        <input name="sender_name" defaultValue={campaign?.sender_name ?? ""} placeholder="Tuna" className={inputClass} />
      </label>
      <label className={`${labelClass} sm:col-span-3`}>
        Ne anlatıyoruz
        <textarea
          name="pitch"
          rows={3}
          defaultValue={campaign?.pitch ?? ""}
          placeholder="Ürün ne yapıyor, bir kurucu neden önemsesin? Yazarken göz önünde durur."
          className={inputClass}
        />
      </label>
    </div>
  );
}
