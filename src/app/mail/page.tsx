import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AutoSubmitSelect } from "@/components/auto-submit-select";
import { Folders, MessageList, MessageView, type Box } from "@/components/mail/inbox/inbox";
import { inboxHref, parseInboxParams } from "@/components/mail/inbox-url";
import { MailTabs } from "@/components/mail/mail-tabs";
import { inputClass } from "@/components/mail/styles";
import { listMailboxes } from "@/mail/mailboxes";
import { SPECIAL_FOLDERS, isSpecialFolder } from "@/mail/reader";

export const metadata: Metadata = { title: "Posta · PrLc" };

/** The mail client: every connected mailbox, read live over IMAP. */
export default function InboxPage({ searchParams }: PageProps<"/mail">) {
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-5">
      <MailTabs active="inbox" />
      <Suspense fallback={<p className="py-10 text-center text-sm text-zinc-400">Yükleniyor…</p>}>
        <Inbox searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const selectClass =
  "rounded-md border border-zinc-300 bg-transparent px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950";

const loading = <p className="py-6 text-center text-sm text-zinc-400">Sunucudan okunuyor…</p>;

async function Inbox({ searchParams }: Pick<PageProps<"/mail">, "searchParams">) {
  const params = await searchParams;
  const state = parseInboxParams(params);
  const mailboxes = await listMailboxes();
  if (mailboxes.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-zinc-500">
        Henüz bağlı posta kutusu yok.{" "}
        <Link href="/settings/mailboxes" className="font-medium text-zinc-900 underline dark:text-zinc-100">
          Posta kutusu bağla
        </Link>
        ; gelen kutun burada görünür, buradan e-posta da gönderebilirsin.
      </p>
    );
  }
  const boxes: Box[] = mailboxes.map(({ id, label, from_email, from_name }) => ({ id, label, from_email, from_name }));
  // One mailbox: there's no "all" to merge. A box that was removed falls back to all.
  if (boxes.length === 1 || (state.box !== "all" && !boxes.some((b) => b.id === state.box))) {
    state.box = boxes.length === 1 ? boxes[0].id : "all";
  }
  // Paths belong to one mailbox; across all of them only special folders make sense.
  if (state.box === "all" && !isSpecialFolder(state.folder)) state.folder = "\\Inbox";

  const open = state.open;
  const listKey = `${state.box}|${state.folder}|${state.q}|${state.page}`;
  const folderName = isSpecialFolder(state.folder) ? SPECIAL_FOLDERS[state.folder] : state.folder;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {boxes.length > 1 && (
          <form action="/mail">
            <AutoSubmitSelect name="box" defaultValue={String(state.box)} aria-label="Posta kutusu" className={selectClass}>
              <option value="all">Tüm posta kutuları</option>
              {boxes.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label} · {b.from_email}
                </option>
              ))}
            </AutoSubmitSelect>
          </form>
        )}
        <form action="/mail" className="flex min-w-60 flex-1 items-center gap-2">
          {state.box !== "all" && <input type="hidden" name="box" value={state.box} />}
          {state.folder !== "\\Inbox" && <input type="hidden" name="folder" value={state.folder} />}
          <input
            name="q"
            defaultValue={state.q}
            placeholder={`${folderName} içinde ara: kişi, konu ya da metin`}
            className={inputClass}
          />
          {state.q && (
            <Link href={inboxHref(state, { q: "", page: 1, open: null })} className="text-sm whitespace-nowrap text-zinc-500 hover:underline">
              Aramayı temizle
            </Link>
          )}
        </form>
      </div>
      {params.sent === "1" && (
        <p className="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">Gönderildi.</p>
      )}

      <div
        className={`grid gap-4 ${open ? "lg:grid-cols-[12rem_minmax(0,22rem)_minmax(0,1fr)]" : "lg:grid-cols-[12rem_minmax(0,1fr)]"}`}
      >
        <aside className={open ? "hidden lg:block" : ""}>
          <Suspense key={String(state.box)} fallback={loading}>
            <Folders state={state} boxes={boxes} />
          </Suspense>
        </aside>
        <section className={open ? "hidden lg:block" : ""}>
          <Suspense key={listKey} fallback={loading}>
            <MessageList state={state} boxes={boxes} />
          </Suspense>
        </section>
        {open && (
          <section className="min-w-0">
            <Suspense key={`${open.box}:${open.uid}:${open.path}`} fallback={loading}>
              <MessageView state={state} open={open} boxes={boxes} />
            </Suspense>
          </section>
        )}
      </div>
    </div>
  );
}
