import type { ImapFlow, ListResponse } from "imapflow";
import { loadConnection } from "./mailboxes";
import { imapClient } from "./transport";

// One logged-in IMAP connection per mailbox, reused across panel requests and closed after a quiet minute.
// Opening a connection costs a TLS handshake and a login (~0.5 s on real hosts); browsing a folder makes
// several requests in a row. ImapFlow queues commands, and getMailboxLock keeps folder selections apart.

const IDLE_MS = 60_000;
const FOLDERS_TTL_MS = 60_000;

type Entry = {
  ready: Promise<ImapFlow>;
  client?: ImapFlow;
  busy: number;
  timer?: ReturnType<typeof setTimeout>;
  folders?: { at: number; list: ListResponse[] };
};

// Next.js dev reloads modules on every change; keep the pool across reloads, like the database pool.
const globalForImap = globalThis as unknown as { prlcImap?: Map<number, Entry> };
const pool = (globalForImap.prlcImap ??= new Map<number, Entry>());

function open(mailboxId: number): Entry {
  const entry: Entry = { busy: 0, ready: Promise.resolve(null as unknown as ImapFlow) };
  entry.ready = (async () => {
    const client = imapClient(await loadConnection(mailboxId));
    entry.client = client;
    client.on("close", () => {
      if (pool.get(mailboxId) === entry) pool.delete(mailboxId);
    });
    await client.connect();
    return client;
  })();
  entry.ready.catch(() => {
    if (pool.get(mailboxId) === entry) pool.delete(mailboxId);
  });
  pool.set(mailboxId, entry);
  return entry;
}

function release(mailboxId: number, entry: Entry) {
  entry.busy--;
  if (entry.busy > 0) return;
  clearTimeout(entry.timer);
  entry.timer = setTimeout(() => {
    if (entry.busy > 0) return;
    if (pool.get(mailboxId) === entry) pool.delete(mailboxId);
    entry.client?.logout().catch(() => entry.client?.close());
  }, IDLE_MS);
  entry.timer.unref?.();
}

/** Runs `fn` with the mailbox's logged-in IMAP client. A connection that dropped is reopened once. */
export async function withImap<T>(mailboxId: number, fn: (client: ImapFlow) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    let entry = pool.get(mailboxId);
    if (!entry || (entry.client && !entry.client.usable)) entry = open(mailboxId);
    entry.busy++;
    clearTimeout(entry.timer);
    try {
      const client = await entry.ready;
      try {
        return await fn(client);
      } catch (err) {
        if (attempt === 0 && !client.usable) {
          if (pool.get(mailboxId) === entry) pool.delete(mailboxId);
          continue;
        }
        throw err;
      }
    } finally {
      release(mailboxId, entry);
    }
  }
}

/** The mailbox's folders, cached for a minute (they rarely change, and LIST runs on every page). */
export async function cachedFolders(mailboxId: number, client: ImapFlow, { fresh = false } = {}) {
  const entry = pool.get(mailboxId);
  if (!fresh && entry?.folders && Date.now() - entry.folders.at < FOLDERS_TTL_MS) return entry.folders.list;
  const list = await client.list();
  if (entry) entry.folders = { at: Date.now(), list };
  return list;
}

/** Forgets a mailbox's connection (after its password or servers change, or it's removed). */
export function dropImap(mailboxId: number) {
  const entry = pool.get(mailboxId);
  pool.delete(mailboxId);
  entry?.ready.then((c) => c.logout()).catch(() => entry.client?.close());
}

/** Closes every pooled connection, so a one-shot CLI command can exit. */
export async function closeImapPool() {
  const entries = [...pool.entries()];
  pool.clear();
  await Promise.all(entries.map(([, e]) => e.ready.then((c) => c.logout()).catch(() => e.client?.close())));
}
