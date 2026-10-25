"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import type { ComposeMode, ComposeResult } from "@/mail/outbox";
import { inputClass, primaryButton, secondaryButton } from "./styles";

export type ComposeDefaults = {
  mailboxId: number;
  to: string;
  cc: string;
  subject: string;
  body: string;
};

const MAX_ATTACHMENTS = 20_000_000;
const label = "block text-xs text-zinc-500";

/**
 * Writes any email from a connected mailbox: new, reply, reply-all or forward. Plain text only. Sent through
 * /mail/send (a route handler, so attachments can be bigger than a server action allows).
 */
export function ComposeForm({
  mailboxes,
  defaults,
  mode,
  refValue,
  back,
  originalAttachments,
}: {
  mailboxes: { id: number; label: string; from_name: string; from_email: string }[];
  defaults: ComposeDefaults;
  mode: ComposeMode;
  refValue: string | null;
  back: string;
  originalAttachments: number;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suppressed, setSuppressed] = useState<string[]>([]);
  const [warning, setWarning] = useState<string | null>(null);
  const [showCc, setShowCc] = useState(Boolean(defaults.cc));
  const [showBcc, setShowBcc] = useState(false);
  const done = `${back}${back.includes("?") ? "&" : "?"}sent=1`;

  const send = async (allowSuppressed: boolean) => {
    if (!form.current || pending) return;
    const data = new FormData(form.current);
    const size = data.getAll("attachments").reduce((n, f) => n + (f instanceof File ? f.size : 0), 0);
    if (size > MAX_ATTACHMENTS) return setError("Ekler toplamda 20 MB'ı geçiyor.");
    if (allowSuppressed) data.set("allow_suppressed", "true");
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/mail/send", { method: "POST", body: data });
      const result = (await response.json()) as ComposeResult;
      if (!result.ok) {
        setError(result.error);
        setSuppressed(result.suppressed ?? []);
      } else if (result.warning) {
        setWarning(result.warning);
      } else {
        router.push(done);
      }
    } catch {
      setError("Sunucuya ulaşılamadı.");
    } finally {
      setPending(false);
    }
  };

  if (warning) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-emerald-700 dark:text-emerald-300">Gönderildi.</p>
        <p className="text-sm text-amber-800 dark:text-amber-300">{warning}</p>
        <Link href={done} className={primaryButton}>
          Devam
        </Link>
      </div>
    );
  }

  return (
    <form
      ref={form}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void send(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          void send(false);
        }
      }}
      className="space-y-3"
    >
      <input type="hidden" name="mode" value={mode} />
      {refValue && <input type="hidden" name="ref" value={refValue} />}

      <label className={label}>
        Kimden
        <select name="mailbox_id" defaultValue={defaults.mailboxId} className={`mt-1 ${inputClass}`}>
          {mailboxes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.from_name} &lt;{m.from_email}&gt;
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        <span className="flex items-baseline justify-between">
          Kime
          <span className="flex gap-3">
            {!showCc && (
              <button type="button" onClick={() => setShowCc(true)} className="hover:underline">
                Bilgi (Cc)
              </button>
            )}
            {!showBcc && (
              <button type="button" onClick={() => setShowBcc(true)} className="hover:underline">
                Gizli (Bcc)
              </button>
            )}
          </span>
        </span>
        <input name="to" defaultValue={defaults.to} placeholder="ad@ornek.com, Ada <ada@ornek.com>" className={`mt-1 ${inputClass}`} autoFocus={!defaults.to} />
      </label>
      {showCc && (
        <label className={label}>
          Bilgi (Cc)
          <input name="cc" defaultValue={defaults.cc} className={`mt-1 ${inputClass}`} />
        </label>
      )}
      {showBcc && (
        <label className={label}>
          Gizli (Bcc)
          <input name="bcc" className={`mt-1 ${inputClass}`} />
        </label>
      )}
      <label className={label}>
        Konu
        <input name="subject" defaultValue={defaults.subject} className={`mt-1 ${inputClass}`} />
      </label>
      <label className={label}>
        Metin
        <textarea
          name="body"
          defaultValue={defaults.body}
          rows={16}
          autoFocus={Boolean(defaults.to)}
          onFocus={(e) => {
            // Replies start above the quote.
            if (mode !== "new" && e.currentTarget.selectionStart === e.currentTarget.value.length) e.currentTarget.setSelectionRange(0, 0);
          }}
          className={`mt-1 font-mono text-[13px] leading-relaxed ${inputClass}`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-500">
        <label className="flex items-center gap-2">
          Ek:
          <input type="file" name="attachments" multiple className="text-xs" />
        </label>
        {mode === "forward" && originalAttachments > 0 && (
          <label className="flex items-center gap-1.5">
            <input type="checkbox" name="forward_attachments" value="true" defaultChecked />
            Orijinal e-postanın {originalAttachments} ekini de ilet
          </label>
        )}
      </div>

      {error && (
        <div className="space-y-1.5 text-sm text-red-700 dark:text-red-300">
          <p>{error}</p>
          {suppressed.length > 0 && (
            <>
              <p className="font-mono text-xs">{suppressed.join(", ")}</p>
              <button type="button" onClick={() => void send(true)} className={secondaryButton}>
                Biliyorum, yine de gönder
              </button>
            </>
          )}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button disabled={pending} className={primaryButton}>
          {pending ? "Gönderiliyor…" : "Gönder"}
        </button>
        <Link href={back} className="text-sm text-zinc-500 hover:underline">
          Vazgeç
        </Link>
        <span className="ml-auto text-xs text-zinc-400">Düz metin gider; takip pikseli yok. ⌘/Ctrl + Enter ile gönder.</span>
      </div>
    </form>
  );
}
