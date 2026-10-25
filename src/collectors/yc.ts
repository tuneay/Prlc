import { fetchJson } from "@/lib/http";
import { saveLaunches, type LaunchInput } from "@/lib/store";

// Community-maintained mirror of the public YC company directory.
const SOURCE = "https://yc-oss.github.io/api/companies/all.json";

type Company = {
  id: number;
  name: string;
  slug: string;
  website: string | null;
  one_liner: string | null;
  batch: string | null;
  status: string;
  stage: string | null;
  team_size: number | null;
  industries: string[] | null;
  launched_at: number | null;
  url: string;
};

/** Active YC companies with a website. */
export async function collectYC(log = console.log) {
  const companies = await fetchJson<Company[]>(SOURCE, { timeoutMs: 60_000 });
  const active = companies.filter((c) => c.status === "Active" && c.website);
  log(`${companies.length} YC companies, ${active.length} active with a website`);

  const launches: LaunchInput[] = active.map((c) => ({
    source: "yc",
    externalId: c.slug,
    name: c.name,
    tagline: c.one_liner,
    url: c.url,
    website: c.website,
    categories: c.industries ?? [],
    launchedAt: c.launched_at ? new Date(c.launched_at * 1000) : null,
    raw: { batch: c.batch, stage: c.stage, teamSize: c.team_size },
  }));
  const saved = await saveLaunches(launches);
  return { companies: active.length, newCompanies: saved.inserted };
}
