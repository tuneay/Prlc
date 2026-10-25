import type { Browser } from "playwright-core";
import { USER_AGENT } from "@/lib/http";

/** A real browser is heavy: few pages at once, whatever the crawl concurrency. */
const MAX_OPEN = 2;
const NAV_TIMEOUT_MS = 15_000;
/** Client-rendered content usually lands within a few seconds of the first paint. */
const SETTLE_MS = 4_000;
const SKIPPED_RESOURCES = new Set(["image", "media", "font"]);

let open = 0;
const waiting: (() => void)[] = [];

async function acquire() {
  if (open < MAX_OPEN) {
    open++;
    return;
  }
  await new Promise<void>((resolve) => waiting.push(resolve));
}

function release() {
  const next = waiting.shift();
  if (next) next();
  else open--;
}

let browser: Promise<Browser | null> | undefined;

/**
 * Headless Chrome: the installed Google Chrome, else the Chromium from `npx playwright install chromium`.
 * Without either (or with PRLC_RENDER=0) rendering is off and the crawl uses static HTML only.
 */
function launch(): Promise<Browser | null> {
  browser ??= (async () => {
    if (process.env.PRLC_RENDER === "0") return null;
    try {
      const { chromium } = await import("playwright-core");
      return await chromium.launch({ channel: "chrome" }).catch(() => chromium.launch());
    } catch (err) {
      console.warn(`rendering client-side pages is off: ${err instanceof Error ? err.message.split("\n")[0] : err}`);
      return null;
    }
  })();
  return browser;
}

/** Loads a page in headless Chrome and returns its HTML once scripts have drawn it, or null on failure. */
export async function renderPage(url: string): Promise<{ url: string; html: string } | null> {
  const b = await launch();
  if (!b) return null;
  await acquire();
  const context = await b.newContext({ userAgent: USER_AGENT, serviceWorkers: "block" }).catch(() => null);
  try {
    if (!context) return null;
    await context.route("**/*", (route) =>
      SKIPPED_RESOURCES.has(route.request().resourceType()) ? route.abort() : route.continue(),
    );
    const page = await context.newPage();
    const res = await page.goto(url, { waitUntil: "domcontentloaded", timeout: NAV_TIMEOUT_MS });
    if (!res || res.status() >= 400) return null;
    await page.waitForLoadState("networkidle", { timeout: SETTLE_MS }).catch(() => {});
    return { url: page.url(), html: await page.content() };
  } catch {
    return null;
  } finally {
    await context?.close().catch(() => {});
    release();
  }
}

export async function closeBrowser() {
  const b = await browser;
  browser = undefined;
  await b?.close().catch(() => {});
}
