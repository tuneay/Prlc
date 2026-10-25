import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
import { Suspense } from "react";
import { formatDateTime, formatNumber } from "@/lib/format";
import { getSummary } from "@/lib/queries";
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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <header className="border-b border-zinc-200 dark:border-zinc-800">
          <div className="mx-auto flex w-full max-w-7xl items-baseline justify-between gap-4 px-4 py-3">
            <Link href="/" className="text-base font-semibold tracking-tight">
              PrLc
            </Link>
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
