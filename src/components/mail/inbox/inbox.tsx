import Link from "next/link";
import { markUnreadAction, moveMessageAction } from "@/app/mail/actions";
import { OUTREACH_STATUSES } from "@/lib/campaigns";
import { formatDateTime } from "@/lib/format";
import { linkAddresses, outreachOfMessageIds, type ProductLink } from "@/mail/links";
import {
  folderOptions,
  getMessage,
  listFolders,
  listMessages,
  SPECIAL_FOLDERS,
  type Address,
  type MessageSummary,
  type SpecialFolder,
} from "@/mail/reader";
import { describeError } from "@/mail/transport";
import { SubmitButton } from "../buttons";
import { secondaryButton } from "../styles";
import { EmailBody, MarkSeen } from "./email-body";
import { composeHref, inboxHref, type InboxState, type OpenRef } from "../inbox-url";

// The mail client's three panes, read live from IMAP. Each loads on its own inside the page's Suspense
// boundaries; a mailbox that can't be reached shows its error in place instead of breaking the page.

export type Box = { id: number; label: string; from_email: string; from_name: string };

export const PAGE_SIZE = 50;

const shortDate = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "2-digit", hour: "2-digit", minute: "2-digit" });

const ownDomains = (boxes: Box[]) => boxes.map((b) => b.from_email.split("@")[1]);

function Problem({ children }: { children: React.ReactNode }) {
  return <p className="rounded-md bg-red-50 px-2.5 py-1.5 text-xs text-red-800 dark:bg-red-950 dark:text-red-200">{children}</p>;
}

const folderLink = (active: boolean) =>
  `flex items-baseline justify-between gap-2 rounded-md px-2 py-1 text-sm ${
    active ? "bg-zinc-100 font-medium dark:bg-zinc-800" : "text-zinc-600 hover:bg-zinc-50 dark:text-zinc-400 dark:hover:bg-zinc-900"
  }`;

/** Folders of the chosen mailbox, or the special folders summed over every mailbox. */
export async function Folders({ state, boxes }: { state: InboxState; boxes: Box[] }) {
  const reset = { page: 1, open: null, q: "" };
  if (state.box === "all") {
    const results = await Promise.allSettled(boxes.map((b) => listFolders(b.id)));
    const unseen = new Map<SpecialFolder, number>();
    const present = new Set<SpecialFolder>(["\\Inbox"]);
    const errors: string[] = [];
    results.forEach((r, i) => {
      if (r.status === "rejected") return errors.push(`${boxes[i].from_email}: ${describeError(r.reason)}`);
      for (const f of r.value) {
        if (!f.specialUse) continue;
        present.add(f.specialUse);
        unseen.set(f.specialUse, (unseen.get(f.specialUse) ?? 0) + (f.unseen ?? 0));
      }
    });
    return (
      <nav className="space-y-0.5">
        {(Object.keys(SPECIAL_FOLDERS) as SpecialFolder[])
          .filter((s) => present.has(s))
          .map((s) => (
            <Link key={s} prefetch={false} href={inboxHref(state, { ...reset, folder: s })} className={folderLink(state.folder === s)}>
              {SPECIAL_FOLDERS[s]}
              {!!unseen.get(s) && s !== "\\Sent" && s !== "\\Drafts" && <span className="text-xs text-zinc-500">{unseen.get(s)}</span>}
            </Link>
          ))}
        {errors.map((e) => (
          <Problem key={e}>{e}</Problem>
        ))}
      </nav>
    );
  }

  let folders;
  try {
    folders = await listFolders(state.box);
  } catch (err) {
    return <Problem>Klasörler okunamadı: {describeError(err)}</Problem>;
  }
  return (
    <nav className="space-y-0.5">
      {folders
        .filter((f) => f.selectable)
        .map((f) => {
          const value = f.specialUse ?? f.path;
          return (
            <Link
              key={f.path}
              prefetch={false}
              href={inboxHref(state, { ...reset, folder: value })}
              className={folderLink(state.folder === value || state.folder === f.path)}
              style={{ paddingLeft: `${0.5 + f.depth * 0.75}rem` }}
              title={f.path}
            >
              <span className="truncate">{f.label}</span>
              {!!f.unseen && f.specialUse !== "\\Sent" && f.specialUse !== "\\Drafts" && (
                <span className="text-xs text-zinc-500">{f.unseen}</span>
              )}
            </Link>
          );
        })}
    </nav>
  );
}

function ProductChip({ link }: { link: ProductLink }) {
  const status = link.outreach[0];
  return (
    <span className="inline-flex max-w-full items-center gap-1 truncate rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
      {link.product}
      {status && <span className="text-emerald-600 dark:text-emerald-400">· {OUTREACH_STATUSES[status.status]}</span>}
    </span>
  );
}

/** One page of the folder, newest first. With every mailbox, their newest messages are merged by date. */
export async function MessageList({ state, boxes }: { state: InboxState; boxes: Box[] }) {
  const targets = state.box === "all" ? boxes : boxes.filter((b) => b.id === state.box);
  const merged = state.box === "all" && targets.length > 1;
  const results = await Promise.allSettled(
    targets.map((b) =>
      listMessages(b.id, state.folder, {
        page: merged ? 1 : state.page,
        pageSize: merged ? PAGE_SIZE * state.page : PAGE_SIZE,
        query: state.q,
      }),
    ),
  );
  let items: MessageSummary[] = [];
  let total = 0;
  const errors: string[] = [];
  results.forEach((r, i) => {
    if (r.status === "rejected") return errors.push(`${targets[i].from_email}: ${describeError(r.reason)}`);
    items.push(...r.value.items);
    total += r.value.total;
  });
  if (merged) {
    items.sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));
    items = items.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
  }

  // In Sent and Drafts the other side is the recipient.
  const outgoing = state.folder === "\\Sent" || state.folder === "\\Drafts";
  const counterpart = (m: MessageSummary): Address | null => (outgoing ? (m.to[0] ?? null) : m.from);
  const links = await linkAddresses(
    items.flatMap((m) => (outgoing ? m.to : m.from ? [m.from] : [])).map((a) => a.address),
    ownDomains(boxes),
  );
  const boxLabel = new Map(boxes.map((b) => [b.id, b.label]));
  const first = (state.page - 1) * PAGE_SIZE;

  return (
    <div className="space-y-2">
      {errors.map((e) => (
        <Problem key={e}>{e}</Problem>
      ))}
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-500">{state.q ? "Aramayla eşleşen e-posta yok." : "Bu klasör boş."}</p>
      ) : (
        <ul className="divide-y divide-zinc-100 overflow-hidden rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {items.map((m) => {
            const who = counterpart(m);
            const link = who ? links.get(who.address) : undefined;
            const open: OpenRef = { box: m.mailboxId, uid: m.uid, path: m.path };
            const active = state.open?.box === m.mailboxId && state.open.uid === m.uid && state.open.path === m.path;
            return (
              <li key={`${m.mailboxId}:${m.path}:${m.uid}`}>
                <Link
                  prefetch={false}
                  href={inboxHref(state, { open })}
                  className={`block px-3 py-2 ${active ? "bg-zinc-100 dark:bg-zinc-800" : "hover:bg-zinc-50 dark:hover:bg-zinc-900"}`}
                >
                  <div className="flex items-baseline gap-2">
                    {!m.seen && <span aria-label="Okunmadı" className="size-2 shrink-0 self-center rounded-full bg-blue-600" />}
                    <span className={`min-w-0 truncate text-sm ${m.seen ? "text-zinc-700 dark:text-zinc-300" : "font-semibold"}`}>
                      {outgoing && "Kime: "}
                      {who ? who.name || who.address : "—"}
                    </span>
                    <span className="ml-auto shrink-0 text-[11px] text-zinc-500 tabular-nums" title={formatDateTime(m.date)}>
                      {m.date ? shortDate.format(m.date) : ""}
                    </span>
                  </div>
                  <p className={`truncate text-sm ${m.seen ? "text-zinc-500" : "font-medium text-zinc-900 dark:text-zinc-100"}`}>
                    {m.answered && <span title="Yanıtlandı">↩ </span>}
                    {m.flagged && <span title="Yıldızlı">★ </span>}
                    {m.subject || "(konu yok)"}
                  </p>
                  {(link || merged) && (
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {merged && (
                        <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                          {boxLabel.get(m.mailboxId)}
                        </span>
                      )}
                      {link && <ProductChip link={link} />}
                    </div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {total > 0 && (
        <div className="flex items-center justify-between text-xs text-zinc-500">
          <span>
            {first + 1}–{Math.min(first + PAGE_SIZE, total)} / {total}
          </span>
          <span className="flex gap-2">
            {state.page > 1 && (
              <Link prefetch={false} href={inboxHref(state, { page: state.page - 1, open: null })} className={secondaryButton}>
                ← Daha yeni
              </Link>
            )}
            {first + PAGE_SIZE < total && (
              <Link prefetch={false} href={inboxHref(state, { page: state.page + 1, open: null })} className={secondaryButton}>
                Daha eski →
              </Link>
            )}
          </span>
        </div>
      )}
    </div>
  );
}

const addressText = (a: Address) => (a.name ? `${a.name} <${a.address}>` : a.address);

function AddressLine({ label, list }: { label: string; list: Address[] }) {
  if (list.length === 0) return null;
  return (
    <p className="text-xs text-zinc-500">
      <span className="inline-block w-12 text-zinc-400">{label}</span>
      {list.map(addressText).join(", ")}
    </p>
  );
}

/** One message: headers, the startup it belongs to, actions, the body and its attachments. */
export async function MessageView({ state, open, boxes }: { state: InboxState; open: OpenRef; boxes: Box[] }) {
  const back = inboxHref(state, { open: null });
  const box = boxes.find((b) => b.id === open.box);
  if (!box) return <Problem>Bu posta kutusu artık bağlı değil.</Problem>;

  let message;
  let folders: { path: string; label: string }[] = [];
  try {
    [message, folders] = await Promise.all([getMessage(open.box, open.path, open.uid), folderOptions(open.box)]);
  } catch (err) {
    return <Problem>E-posta okunamadı: {describeError(err)}</Problem>;
  }
  if (!message) {
    return <p className="py-8 text-center text-sm text-zinc-500">Bu e-posta artık burada değil; taşınmış ya da silinmiş olabilir.</p>;
  }

  const people = [...message.from, ...message.to, ...message.cc];
  const [links, thread] = await Promise.all([
    linkAddresses(people.map((a) => a.address), ownDomains(boxes)),
    outreachOfMessageIds([message.messageId, message.inReplyTo, ...message.references].filter((id): id is string => !!id)),
  ]);
  const products = [...new Map([...links.values()].map((l) => [l.product_id, l])).values()];
  // Reply-all is worth offering when someone besides the sender and the user's own mailboxes is on it.
  const others = [...message.to, ...message.cc].filter(
    (a) => !boxes.some((b) => b.from_email === a.address) && !message.from.some((f) => f.address === a.address),
  );
  const here = inboxHref(state, { open });
  const move = moveMessageAction.bind(null, open.box, open.path, open.uid, back);

  return (
    <article className="space-y-4">
      <Link href={back} prefetch={false} className="text-sm text-zinc-500 hover:underline lg:hidden">
        ← Listeye dön
      </Link>
      <header className="space-y-1.5">
        <h2 className="text-lg font-semibold tracking-tight">{message.subject || "(konu yok)"}</h2>
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium">{message.from[0]?.name || message.from[0]?.address || "—"}</span>
          {message.from[0]?.name && <span className="font-mono text-xs text-zinc-500">{message.from[0].address}</span>}
          <span className="ml-auto text-xs text-zinc-500">{formatDateTime(message.date)}</span>
        </p>
        <AddressLine label="Kime" list={message.to} />
        <AddressLine label="Bilgi" list={message.cc} />
        {boxes.length > 1 && <p className="text-xs text-zinc-400">{box.label} posta kutusunda · {open.path}</p>}
      </header>

      {(products.length > 0 || thread) && (
        <div className="flex flex-wrap gap-2 text-xs">
          {products.map((p) => (
            <span key={p.product_id} className="inline-flex flex-wrap items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-1 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
              <Link href={`/products/${p.product_id}`} className="font-medium underline">
                {p.product}
              </Link>
              {p.outreach.map((o) => (
                <Link key={o.id} href={`/mail/${o.id}`} className="hover:underline">
                  · {o.campaign}: {OUTREACH_STATUSES[o.status]}
                </Link>
              ))}
            </span>
          ))}
          {thread && (
            <Link href={`/mail/${thread.outreach_id}`} className="rounded-md bg-zinc-100 px-2 py-1 hover:underline dark:bg-zinc-800">
              Bu e-posta bir outreach yazışmasında →
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Link href={composeHref("reply", open, here)} className={secondaryButton}>
          Yanıtla
        </Link>
        {others.length > 0 && (
          <Link href={composeHref("all", open, here)} className={secondaryButton}>
            Tümünü yanıtla
          </Link>
        )}
        <Link href={composeHref("forward", open, here)} className={secondaryButton}>
          İlet
        </Link>
        <form action={markUnreadAction.bind(null, open.box, open.path, open.uid, back)}>
          <SubmitButton className={secondaryButton}>Okunmadı yap</SubmitButton>
        </form>
        <form action={move}>
          <input type="hidden" name="destination" value={"\\Archive"} />
          <SubmitButton pendingLabel="Taşınıyor…" className={secondaryButton}>
            Arşivle
          </SubmitButton>
        </form>
        <form action={move}>
          <input type="hidden" name="destination" value={"\\Trash"} />
          <SubmitButton pendingLabel="Taşınıyor…" className={secondaryButton}>
            Çöpe at
          </SubmitButton>
        </form>
        <form action={move} className="flex items-center gap-1">
          <select name="destination" defaultValue="" aria-label="Taşınacak klasör" className="rounded-md border border-zinc-300 bg-transparent px-1.5 py-1 text-sm dark:border-zinc-700 dark:bg-zinc-950">
            <option value="" disabled>
              Klasöre taşı…
            </option>
            {folders
              .filter((f) => f.path !== open.path)
              .map((f) => (
                <option key={f.path} value={f.path}>
                  {f.label}
                </option>
              ))}
          </select>
          <SubmitButton className={secondaryButton}>Taşı</SubmitButton>
        </form>
      </div>

      <EmailBody html={message.html} text={message.text} remoteImages={message.remoteImages} />

      {message.attachments.length > 0 && (
        <section>
          <h3 className="mb-1.5 text-xs font-semibold text-zinc-500">Ekler</h3>
          <ul className="flex flex-wrap gap-2">
            {message.attachments.map((a) => (
              <li key={a.part}>
                <a
                  href={`/mail/attachment?${new URLSearchParams({ box: String(open.box), path: open.path, uid: String(open.uid), part: a.part })}`}
                  className="inline-flex items-center gap-2 rounded-md border border-zinc-200 px-2.5 py-1.5 text-sm hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-900"
                >
                  <span className="max-w-60 truncate">{a.filename}</span>
                  <span className="text-xs text-zinc-500">{formatSize(a.size)}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!message.seen && <MarkSeen box={open.box} path={open.path} uid={open.uid} />}
    </article>
  );
}

function formatSize(bytes: number) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${Math.round(bytes / 1_000)} KB`;
  return `${bytes} B`;
}
