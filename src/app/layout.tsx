import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { CampaignSwitcher } from "@/components/campaign-switcher";
import { formatDateTime, formatNumber } from "@/lib/format";
import { getCurrentCampaign, getSummary, listCampaigns } from "@/lib/queries";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "PrLc",
  description: "Lansman yapmış girişimler ve kurucularına ulaşma bilgileri",
};

async function Summary() {
  const s = await getSummary();
  return (
    <p className="text-xs text-zinc-500 dark:text-zinc-400">
      {formatNumber(s.products)} ürün · {formatNumber(s.with_email)} e-postalı · {formatNumber(s.checked)} tarandı ·
      son güncelleme {formatDateTime(s.last_run)}
    </p>
  );
}

async function CampaignNav() {
  const [current, campaigns] = await Promise.all([getCurrentCampaign(), listCampaigns()]);
  return (
    <nav className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {current ? (
        <CampaignSwitcher campaigns={campaigns.map(({ id, name }) => ({ id, name }))} currentId={current.id} />
      ) : (
        <span className="text-zinc-400">Kampanya yok</span>
      )}
      {current && (
        <Link href={`/campaigns/${current.id}`} className="text-zinc-500 hover:underline">
          Şablonlar
        </Link>
      )}
      <Link href="/campaigns" className="text-zinc-500 hover:underline">
        Kampanyalar
      </Link>
      <Link href="/mail" className="text-zinc-500 hover:underline">
        Posta
      </Link>
    </nav>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
            <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
              <Link href="/" className="text-base font-semibold tracking-tight">
                PrLc
              </Link>
              <Suspense fallback={<span className="text-sm text-zinc-400">…</span>}>
                <CampaignNav />
              </Suspense>
            </div>
            <Suspense fallback={<p className="text-xs text-zinc-400">…</p>}>
              <Summary />
            </Suspense>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
