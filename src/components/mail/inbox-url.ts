// The inbox's state lives in the URL: /mail?box=1&folder=INBOX&q=…&page=2&open=1:4021:INBOX
// box is a mailbox id or "all"; folder is a path, or a special-use name ("\Sent") that each mailbox resolves.

export type OpenRef = { box: number; uid: number; path: string };

export type InboxState = {
  box: number | "all";
  folder: string;
  q: string;
  page: number;
  open: OpenRef | null;
};

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value)?.trim() ?? "";

/** "1:4021:INBOX.Sent" → mailbox 1, uid 4021, path "INBOX.Sent" (the path may itself contain colons). */
export function parseOpen(value: string): OpenRef | null {
  const match = /^(\d+):(\d+):(.+)$/.exec(value);
  if (!match) return null;
  return { box: Number(match[1]), uid: Number(match[2]), path: match[3] };
}

export const formatOpen = (o: OpenRef) => `${o.box}:${o.uid}:${o.path}`;

export function parseInboxParams(params: Record<string, string | string[] | undefined>): InboxState {
  const box = one(params.box);
  return {
    box: /^\d+$/.test(box) ? Number(box) : "all",
    folder: one(params.folder) || "\\Inbox",
    q: one(params.q).slice(0, 200),
    page: Math.max(1, Math.min(1000, Number(one(params.page)) || 1)),
    open: parseOpen(one(params.open)),
  };
}

export function inboxHref(state: InboxState, change: Partial<InboxState> = {}) {
  const next = { ...state, ...change };
  const params = new URLSearchParams();
  if (next.box !== "all") params.set("box", String(next.box));
  if (next.folder !== "\\Inbox") params.set("folder", next.folder);
  if (next.q) params.set("q", next.q);
  if (next.page > 1) params.set("page", String(next.page));
  if (next.open) params.set("open", formatOpen(next.open));
  const query = params.toString();
  return query ? `/mail?${query}` : "/mail";
}

export function composeHref(mode: "reply" | "all" | "forward", ref: OpenRef, back: string) {
  return `/mail/compose?${new URLSearchParams({ mode, ref: formatOpen(ref), back }).toString()}`;
}
