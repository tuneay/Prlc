"use client";

import { useState } from "react";

type Props = {
  name: string;
  logoUrl: string | null;
  website: string;
  /** Product dedupe key; contains a "/" for products on shared hosts. */
  siteKey: string;
  size?: number;
};

/** Absolute http(s) URL, or null when the value can't be used as an image source. */
function resolve(url: string, base: string) {
  try {
    const resolved = new URL(url, base);
    return resolved.protocol === "https:" || resolved.protocol === "http:" ? resolved.href : null;
  } catch {
    return null;
  }
}

/**
 * The product's logo: the stored logo_url, then the site's own /favicon.ico,
 * then a letter avatar, which also shows while an image is still loading.
 * Images load straight from the product's site, never through a third-party
 * favicon service.
 */
export function ProductLogo({ name, logoUrl, website, siteKey, size = 32 }: Props) {
  const candidates = [
    logoUrl ? resolve(logoUrl, website) : null,
    // On a shared host (github.com/acme/tool) the favicon is the host's, not the product's.
    siteKey.includes("/") ? null : resolve("/favicon.ico", website),
  ].filter((url, i, all): url is string => url != null && all.indexOf(url) === i);

  const [failed, setFailed] = useState<string[]>([]);
  const [loaded, setLoaded] = useState<string | null>(null);
  const src = candidates.find((url) => !failed.includes(url));
  const shown = src != null && loaded === src;

  const skip = (url: string) => setFailed((f) => (f.includes(url) ? f : [...f, url]));
  // Some sites answer /favicon.ico with a 1×1 placeholder.
  const check = (img: HTMLImageElement, url: string) => (img.naturalWidth > 1 ? setLoaded(url) : skip(url));

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md ring-1 ring-zinc-950/10 dark:ring-white/15 ${
        shown ? "bg-white" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"
      }`}
      style={{ width: size, height: size }}
    >
      {!shown && (
        <span aria-hidden className="font-semibold" style={{ fontSize: Math.round(size * 0.44) }}>
          {[...name.trim()][0]?.toUpperCase() ?? "?"}
        </span>
      )}
      {src && (
        // A plain <img>: logos come from arbitrary product domains, which next/image would proxy.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={src}
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 h-full w-full object-contain ${shown ? "" : "opacity-0"}`}
          // An image that settled before hydration never fires onLoad or onError.
          ref={(img) => {
            if (img?.complete) check(img, src);
          }}
          onLoad={(e) => check(e.currentTarget, src)}
          onError={() => skip(src)}
        />
      )}
    </span>
  );
}
