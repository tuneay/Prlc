import Form from "next/form";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteTemplate, saveTemplate, selectCampaign, setCampaignArchived, updateCampaign } from "@/app/actions";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { CampaignFields } from "@/components/campaign-fields";
import { TemplateEditor } from "@/components/template-editor";
import { PLACEHOLDERS, placeholderValues } from "@/lib/campaigns";
import { getCampaign, getCurrentCampaign, getSampleRows, listTemplates } from "@/lib/queries";

const STEP_LABELS: Record<number, string> = {
  1: "1. e-posta",
  2: "2. takip (aynı thread'de)",
  3: "3. son temas (aynı thread'de)",
};

export default function CampaignPage({ params, searchParams }: PageProps<"/campaigns/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5">
      <Link href="/campaigns" className="text-sm text-zinc-500 hover:underline">
        ← Kampanyalar
      </Link>
      <Suspense fallback={<p className="py-10 text-sm text-zinc-400">Yükleniyor…</p>}>
        <CampaignDetail params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function CampaignDetail({ params, searchParams }: Pick<PageProps<"/campaigns/[id]">, "params" | "searchParams">) {
  const id = Number((await params).id);
  const campaign = Number.isInteger(id) ? await getCampaign(id) : null;
  if (!campaign) notFound();

  const [templates, samples, current, query] = await Promise.all([
    listTemplates(campaign.id),
    getSampleRows(campaign.id),
    getCurrentCampaign(),
    searchParams,
  ]);
  const sampleId = Number(Array.isArray(query.sample) ? query.sample[0] : query.sample);
  const sample = samples.find((s) => s.product_id === sampleId) ?? samples[0] ?? null;
  const values = sample
    ? placeholderValues({ ...sample, sender_name: campaign.sender_name, campaign: campaign.name })
    : null;
  const archived = campaign.archived_at != null;

  return (
    <div className="mt-3 space-y-8">
      <header className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{campaign.name}</h1>
        {campaign.website && (
          <a href={campaign.website} target="_blank" rel="noreferrer" className="text-sm text-zinc-500 hover:underline">
            {campaign.website}
          </a>
        )}
        {archived && <span className="text-sm text-zinc-400">arşivde</span>}
        <span className="ml-auto flex items-center gap-3 text-sm">
          {current?.id === campaign.id ? (
            <span className="text-emerald-700 dark:text-emerald-300">Panelde seçili</span>
          ) : (
            !archived && (
              <form action={selectCampaign.bind(null, campaign.id)}>
                <button className="text-zinc-600 hover:underline dark:text-zinc-300">Panelde bunu göster</button>
              </form>
            )
          )}
          <form action={setCampaignArchived.bind(null, campaign.id, !archived)}>
            <button className="text-zinc-500 hover:underline">{archived ? "Arşivden çıkar" : "Arşivle"}</button>
          </form>
        </span>
      </header>

      <section>
        <h2 className="mb-2 text-sm font-semibold text-zinc-500">Kampanya bilgileri</h2>
        <form
          key={campaign.id}
          action={updateCampaign.bind(null, campaign.id)}
          className="space-y-3 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800"
        >
          <CampaignFields campaign={campaign} />
          <button className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
            Kaydet
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 className="text-sm font-semibold text-zinc-500">Şablonlar</h2>
          {samples.length > 0 && (
            <Form action={`/campaigns/${campaign.id}`} className="ml-auto flex items-center gap-2 text-sm text-zinc-500">
              Önizleme:
              <AutoSubmitSelect
                name="sample"
                defaultValue={sample?.product_id}
                className="max-w-xs rounded-md border border-zinc-300 bg-transparent px-2 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-950"
              >
                {samples.map((s) => (
                  <option key={s.product_id} value={s.product_id}>
                    {s.product}
                    {s.notes ? " · notlu" : ""}
                    {s.contact_email ? ` · ${s.contact_email}` : ""}
                  </option>
                ))}
              </AutoSubmitSelect>
              {sample && (
                <Link href={`/products/${sample.product_id}`} className="hover:underline">
                  aç →
                </Link>
              )}
            </Form>
          )}
        </div>
        {sample?.outreach_id == null && samples.length > 0 && (
          <p className="text-xs text-zinc-500">
            Kampanyada henüz girişim yok; önizleme e-postası olan son lansmanlardan birini kullanıyor.
          </p>
        )}
        <p className="text-xs text-zinc-500">
          Kullanılabilecek alanlar:{" "}
          {Object.entries(PLACEHOLDERS).map(([name, label], i) => (
            <span key={name}>
              {i > 0 && ", "}
              <code className="font-mono">{`{{${name}}}`}</code> ({label.toLocaleLowerCase("tr")})
            </span>
          ))}
          . Ad bilinmiyorsa <code className="font-mono">{"{{first_name}}"}</code> “there” olur. Köşeli parantezli
          kısımlar (<code className="font-mono">[summary link]</code>) göndermeden önce elle doldurulur.
        </p>

        {[1, 2, 3].map((step) => {
          const forStep = templates.filter((t) => t.step === step);
          if (forStep.length === 0) return null;
          return (
            <div key={step} className="space-y-3">
              <h3 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">{STEP_LABELS[step]}</h3>
              {forStep.map((t) => (
                <div key={t.id} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
                  <TemplateEditor
                    template={t}
                    values={values}
                    action={saveTemplate.bind(null, campaign.id, t.id)}
                    deleteAction={deleteTemplate.bind(null, t.id)}
                  />
                </div>
              ))}
            </div>
          );
        })}

        <div className="space-y-3">
          <h3 className="text-xs font-semibold tracking-wide text-zinc-400 uppercase">Yeni şablon</h3>
          <div className="rounded-lg border border-dashed border-zinc-300 p-4 dark:border-zinc-700">
            {/* Remounts once a template is added, so the form starts empty again. */}
            <TemplateEditor
              key={`${campaign.id}:${templates.length}`}
              template={null}
              values={values}
              action={saveTemplate.bind(null, campaign.id, null)}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
