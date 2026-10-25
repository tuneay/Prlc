export const USER_AGENT = "Mozilla/5.0 (compatible; PrLc/0.1; +https://upvera.co)";

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Thrown when a host tells us to slow down; callers stop the batch instead of retrying blindly. */
export class RateLimitedError extends Error {
  constructor(public readonly url: string, public readonly status: number) {
    super(`Rate limited (${status}) at ${url}`);
  }
}

export type FetchedPage = {
  status: number;
  url: string;
  contentType: string;
  text: string;
};

type FetchOptions = {
  timeoutMs?: number;
  maxBytes?: number;
  retries?: number;
};

/** GET a text resource, following redirects, with a timeout and a body size cap. */
export async function fetchText(url: string, opts: FetchOptions = {}): Promise<FetchedPage> {
  const { timeoutMs = 15_000, maxBytes = 2_000_000, retries = 2 } = opts;

  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "user-agent": USER_AGENT, accept: "text/html,application/xhtml+xml,application/xml,application/json;q=0.9,*/*;q=0.5" },
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 429 || res.status === 503) {
        if (attempt < retries) {
          await sleep(2_000 * 2 ** attempt);
          continue;
        }
        throw new RateLimitedError(url, res.status);
      }
      return {
        status: res.status,
        url: res.url || url,
        contentType: res.headers.get("content-type") ?? "",
        text: await readCapped(res, maxBytes),
      };
    } catch (err) {
      if (err instanceof RateLimitedError || attempt >= retries) throw err;
      await sleep(1_000 * 2 ** attempt);
    }
  }
}

export async function fetchJson<T>(url: string, opts: FetchOptions = {}): Promise<T> {
  const page = await fetchText(url, { maxBytes: 50_000_000, ...opts });
  if (page.status !== 200) throw new Error(`HTTP ${page.status} for ${url}`);
  return JSON.parse(page.text) as T;
}

/** Returns the Location of a redirect without following it, or null when the URL does not redirect. */
export async function resolveRedirect(url: string): Promise<{ status: number; location: string | null }> {
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  await res.body?.cancel();
  if (res.status === 429 || res.status === 403) throw new RateLimitedError(url, res.status);
  const location = res.headers.get("location");
  return { status: res.status, location: location ? new URL(location, url).toString() : null };
}

async function readCapped(res: Response, maxBytes: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < maxBytes) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/** Runs `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return results;
}
