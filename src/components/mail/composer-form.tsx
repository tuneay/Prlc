"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { composeAction, type ComposeState } from "@/app/mail/actions";
import type { PlaceholderValues } from "@/lib/campaigns";
import type { ComposerData } from "@/mail/queries";
import { contentProblems, followUpSubject, isEmail, renderEmail, senderNameOf, wordCount } from "@/mail/render";
import { Marked } from "./marked";
import { inputClass, primaryButton, secondaryButton } from "./styles";

const STEP_LABELS: Record<number, string> = { 1: "İlk e-posta", 2: "1. takip", 3: "2. takip (son)" };

type Props = {
  outreachId: number;
  step: number;
  values: PlaceholderValues;
  campaignSender: string | null;
  firstSubject: string | null;
  defaultTo: string;
  defaultMailboxId: number | null;
  blockers: string[];
  draft: ComposerData["draft"];
  templates: ComposerData["templates"];
  mailboxes: ComposerData["mailboxes"];
};

/** Writes one email of an outreach: pick mailbox and template, read the exact email, edit it, save or send. */
export function ComposerForm(props: Props) {
  const { outreachId, step, templates, mailboxes, draft } = props;
  const [state, formAction, pending] = useActionState<ComposeState, FormData>(composeAction, null);
  // Submitted by hand rather than <form action>: React resets a form after its action, and the textarea and
  // selects here are controlled, so the screen would show the first text while the state kept the edits.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    if (submitter?.getAttribute("value") === "send" && !window.confirm(`${to} adresine şimdi gönderilsin mi?\n\nKonu: ${subject}`)) {
      return;
    }
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => formAction(data));
  };

  const firstUsable = mailboxes.find((m) => !m.paused) ?? mailboxes[0];
  const [mailboxId, setMailboxId] = useState(
    draft?.mailbox_id ?? props.defaultMailboxId ?? firstUsable?.id ?? 0,
  );
  const mailbox = mailboxes.find((m) => m.id === mailboxId) ?? null;
  const [templateId, setTemplateId] = useState<number | null>(draft ? draft.template_id : (templates[0]?.id ?? null));
  const template = templates.find((t) => t.id === templateId) ?? null;

  const fill = (t: typeof template, mb: typeof mailbox) => {
    if (!t) return { subject: step > 1 && props.firstSubject ? followUpSubject(props.firstSubject) : "", body: "" };
    const values = { ...props.values, sender_name: senderNameOf(props.campaignSender, mb?.from_name ?? null) };
    return renderEmail(t, values, { step, firstSubject: props.firstSubject });
  };
  const initial = draft ? { subject: draft.subject, body: draft.body_text } : fill(template, mailbox);
  const [to, setTo] = useState(draft?.to_email ?? props.defaultTo);
  const [subject, setSubject] = useState(initial.subject);
  const [body, setBody] = useState(initial.body);
  const [dirty, setDirty] = useState(false);

  const refill = (t: typeof template, mb: typeof mailbox) => {
    const next = fill(t, mb);
    setSubject(next.subject);
    setBody(next.body);
    setDirty(false);
  };

  // Same rule as the server: without a template, any [bracket] counts as a part left to fill.
  const templateText = template ? `${template.subject}\n${template.body}` : null;
  const problems = [
    ...props.blockers,
    ...(isEmail(to) ? [] : ["Alıcı adresi geçersiz."]),
    ...contentProblems(subject, body, templateText),
  ];
  const mailboxProblem = !mailbox
    ? "Posta kutusu seç."
    : mailbox.paused
      ? "Bu posta kutusu duraklatıldı."
      : mailbox.sent_24h >= mailbox.daily_limit
        ? `Günlük limit doldu (${mailbox.sent_24h}/${mailbox.daily_limit}).`
        : null;
  const canSend = problems.length === 0 && !mailboxProblem && !pending;
  const words = wordCount(body);

  return (
    <form onSubmit={submit} className="space-y-3">
      <input type="hidden" name="outreach_id" value={outreachId} />
      <input type="hidden" name="step" value={step} />
      <input type="hidden" name="template_id" value={templateId ?? ""} />

      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">{STEP_LABELS[step]}</span>
        {draft && (
          <span className="text-xs text-zinc-500">
            {draft.status === "scheduled"
              ? "Onaylandı, sırada. Düzenlersen tekrar taslak olur."
              : draft.status === "failed"
                ? "Gönderilemedi; düzeltip tekrar dene."
                : "Kayıtlı taslak"}
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs text-zinc-500">
          Gönderen posta kutusu
          <select
            name="mailbox_id"
            value={mailboxId}
            onChange={(e) => {
              const next = mailboxes.find((m) => m.id === Number(e.target.value)) ?? null;
              setMailboxId(Number(e.target.value));
              // The sender name can come from the mailbox; refresh untouched text.
              if (!dirty && !props.campaignSender) refill(template, next);
            }}
            className={`mt-1 ${inputClass}`}
          >
            {mailboxes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.from_name} &lt;{m.from_email}&gt; · {m.sent_24h}/{m.daily_limit}
                {m.paused ? " · duraklatıldı" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-xs text-zinc-500">
          Şablon
          <select
            value={templateId ?? ""}
            onChange={(e) => {
              const next = templates.find((t) => t.id === Number(e.target.value)) ?? null;
              if (dirty && !window.confirm("Metinde yaptığın değişiklikler şablonla değişsin mi?")) return;
              setTemplateId(next?.id ?? null);
              refill(next, mailbox);
            }}
            className={`mt-1 ${inputClass}`}
          >
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
            <option value="">Şablonsuz, kendim yazarım</option>
          </select>
        </label>
      </div>

      <label className="block text-xs text-zinc-500">
        Kime
        <input
          name="to"
          type="email"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          className={`mt-1 font-mono ${inputClass}`}
        />
      </label>
      <label className="block text-xs text-zinc-500">
        Konu{step > 1 && " (takipler ilk e-postanın konusuyla aynı konuşmada gider)"}
        <input
          name="subject"
          value={subject}
          onChange={(e) => {
            setSubject(e.target.value);
            setDirty(true);
          }}
          className={`mt-1 ${inputClass}`}
        />
      </label>
      <label className="block text-xs text-zinc-500">
        Metin
        <textarea
          name="body"
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setDirty(true);
          }}
          rows={Math.min(18, Math.max(8, body.split("\n").length + 1))}
          className={`mt-1 leading-relaxed ${inputClass}`}
        />
      </label>
      <p className="text-xs text-zinc-500">
        {words} kelime
        <span className="text-zinc-400"> · araştırma 50–80 kelime ve düz metin öneriyor; takip pikseli ve link takibi yok.</span>
        {dirty && template && (
          <button type="button" onClick={() => refill(template, mailbox)} className="ml-2 underline">
            Şablondan yeniden doldur
          </button>
        )}
      </p>

      <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-900/60">
        <p className="mb-1 text-xs font-medium text-zinc-500">Alıcının göreceği e-posta</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-xs text-zinc-600 dark:text-zinc-400">
          <dt>Kimden</dt>
          <dd>{mailbox ? `${mailbox.from_name} <${mailbox.from_email}>` : "—"}</dd>
          <dt>Kime</dt>
          <dd className="font-mono">{to || "—"}</dd>
          <dt>Konu</dt>
          <dd className="font-medium text-zinc-900 dark:text-zinc-100">
            <Marked text={subject} />
          </dd>
        </dl>
        <p className="mt-2 border-t border-zinc-200 pt-2 whitespace-pre-wrap dark:border-zinc-800">
          <Marked text={body} />
        </p>
      </div>

      {(problems.length > 0 || mailboxProblem) && (
        <ul className="space-y-0.5 text-sm text-red-700 dark:text-red-300">
          {[...problems, ...(mailboxProblem ? [mailboxProblem] : [])].map((p) => (
            <li key={p}>• {p}</li>
          ))}
        </ul>
      )}
      {draft?.error && !state && <p className="text-sm text-red-700 dark:text-red-300">Son deneme: {draft.error}</p>}
      {state && (
        <p className={`text-sm ${state.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
          {state.message}
          {state.ok && !state.message.startsWith("Gönderildi") && (
            <>
              {" "}
              <Link href="/mail/outreach" className="underline">
                Outreach
              </Link>
            </>
          )}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button name="intent" value="send" disabled={!canSend} className={primaryButton}>
          {pending ? "Çalışıyor…" : "Şimdi gönder"}
        </button>
        <button name="intent" value="save" disabled={!mailbox || pending} className={secondaryButton}>
          Taslak olarak kaydet
        </button>
        <span className="text-xs text-zinc-400">Taslaklar Posta → Outreach sayfasında toplu onaylanır ve aralıklarla gider.</span>
      </div>
    </form>
  );
}
