import Image from "next/image";
import { SOURCES, STATUSES, type SourceKey, type Status } from "@/lib/queries";

// Each platform's own mark, self-hosted in public/platforms. Show HN and HN Hiring use Hacker News' "Y".
const SOURCE_MARKS: Record<SourceKey, { src: string; platform: string }> = {
  producthunt: { src: "/platforms/producthunt.svg", platform: "Product Hunt" },
  showhn: { src: "/platforms/hackernews.svg", platform: "Hacker News · Show HN" },
  yc: { src: "/platforms/ycombinator.svg", platform: "Y Combinator" },
  hnhiring: { src: "/platforms/hackernews.svg", platform: "Hacker News · Who is hiring?" },
  tinylaunch: { src: "/platforms/tinylaunch.svg", platform: "TinyLaunch" },
  fazier: { src: "/platforms/fazier.png", platform: "Fazier" },
  devhunt: { src: "/platforms/devhunt.png", platform: "DevHunt" },
  antler: { src: "/platforms/antler.png", platform: "Antler portföyü" },
};

const STATUS_STYLES: Record<Status, string> = {
  new: "text-zinc-500 dark:text-zinc-400",
  contacted: "text-blue-700 dark:text-blue-300",
  replied: "text-emerald-700 dark:text-emerald-300",
  not_interested: "text-zinc-400 line-through dark:text-zinc-500",
  skip: "text-zinc-400 dark:text-zinc-500",
};

/** The platform's mark with its short name; the full platform name is the tooltip. */
export function SourceBadge({ source }: { source: SourceKey }) {
  const { src, platform } = SOURCE_MARKS[source];
  return (
    <span
      title={platform}
      className="inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-zinc-600 dark:text-zinc-300"
    >
      <Image src={src} alt="" width={14} height={14} className="size-3.5 shrink-0" />
      {SOURCES[source]}
    </span>
  );
}

export function StatusLabel({ status }: { status: Status }) {
  return <span className={`text-xs font-medium ${STATUS_STYLES[status]}`}>{STATUSES[status]}</span>;
}

const SOCIAL_LABELS: Record<string, string> = {
  x: "X",
  linkedin: "in",
  github: "GH",
  instagram: "IG",
  youtube: "YT",
  discord: "DC",
};

export function SocialChips({ kinds }: { kinds: string[] }) {
  return (
    <span className="inline-flex gap-1">
      {kinds.map((kind) => (
        <span
          key={kind}
          className="rounded bg-zinc-100 px-1 text-[10px] font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
        >
          {SOCIAL_LABELS[kind] ?? kind}
        </span>
      ))}
    </span>
  );
}
