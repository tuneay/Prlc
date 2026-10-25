"use client";

import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  manualFills,
  missingPlaceholders,
  PLACEHOLDERS,
  renderTemplate,
  type Placeholder,
  type PlaceholderValues,
} from "@/lib/campaigns";

type Template = { name: string; step: number; subject: string; body: string };

const inputClass =
  "w-full rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950";

function SaveButton({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      disabled={pending}
      className="rounded-md bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
    >
      {pending ? "Kaydediliyor…" : label}
    </button>
  );
}

/** Rendered text with what still needs filling marked: unfilled {{placeholders}} red, [manual parts] amber. */
function Marked({ text }: { text: string }) {
  return text.split(/(\{\{\s*\w+\s*\}\}|\[[^\]\n]{1,80}\])/g).map((part, i) =>
    i % 2 === 0 ? (
      part
    ) : (
      <mark
        key={i}
        className={`rounded px-0.5 ${
          part.startsWith("{{")
            ? "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
            : "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200"
        }`}
      >
        {part}
      </mark>
    ),
  );
}

/** Edits one template, with a live preview filled from a real outreach row (`values`). */
export function TemplateEditor({
  template,
  values,
  action,
  deleteAction,
}: {
  template: Template | null;
  values: PlaceholderValues | null;
  action: (formData: FormData) => Promise<void>;
  deleteAction?: (formData: FormData) => Promise<void>;
}) {
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "");
  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastFocused = useRef<"subject" | "body">("body");
  const dirty = template ? subject !== template.subject || body !== template.body : false;

  const insert = (name: Placeholder) => {
    const target = lastFocused.current;
    const el = target === "subject" ? subjectRef.current : bodyRef.current;
    const tag = `{{${name}}}`;
    const current = target === "subject" ? subject : body;
    const start = el?.selectionStart ?? current.length;
    const end = el?.selectionEnd ?? current.length;
    const next = current.slice(0, start) + tag + current.slice(end);
    (target === "subject" ? setSubject : setBody)(next);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  const missing = values ? missingPlaceholders(`${subject}\n${body}`, values) : [];
  const manual = manualFills(`${subject}\n${body}`);

  return (
    <form action={action} className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-2">
        <div className="flex gap-2">
          <input name="name" defaultValue={template?.name} placeholder="Şablon adı" className={inputClass} required />
          <select name="step" defaultValue={template?.step ?? 1} className={`${inputClass} w-auto`}>
            <option value={1}>1. e-posta</option>
            <option value={2}>2. takip</option>
            <option value={3}>3. son temas</option>
          </select>
        </div>
        <input
          ref={subjectRef}
          name="subject"
          value={subject}
          onChange={(e) => setSubject(e.currentTarget.value)}
          onFocus={() => (lastFocused.current = "subject")}
          placeholder="Konu"
          className={inputClass}
          required
        />
        <textarea
          ref={bodyRef}
          name="body"
          value={body}
          onChange={(e) => setBody(e.currentTarget.value)}
          onFocus={() => (lastFocused.current = "body")}
          rows={12}
          placeholder="Metin"
          className={`${inputClass} font-mono text-[13px] leading-relaxed`}
          required
        />
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500">
          Ekle:
          {Object.entries(PLACEHOLDERS).map(([name, label]) => (
            <button
              key={name}
              type="button"
              title={label}
              onClick={() => insert(name as Placeholder)}
              className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            >
              {`{{${name}}}`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 pt-1">
          <SaveButton label={template ? "Kaydet" : "Şablonu ekle"} />
          {dirty && <span className="text-xs text-amber-700 dark:text-amber-300">Kaydedilmemiş değişiklik var</span>}
          {deleteAction && (
            <button
              formAction={deleteAction}
              formNoValidate
              onClick={(e) => {
                if (!window.confirm("Bu şablon silinsin mi?")) e.preventDefault();
              }}
              className="ml-auto text-sm text-zinc-500 hover:text-red-700 hover:underline"
            >
              Sil
            </button>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900/40">
        {values ? (
          <>
            <p className="border-b border-zinc-200 pb-2 dark:border-zinc-800">
              <span className="text-zinc-400">Konu: </span>
              <span className="font-medium">
                <Marked text={renderTemplate(subject, values)} />
              </span>
            </p>
            <div className="pt-2 leading-relaxed whitespace-pre-wrap">
              <Marked text={renderTemplate(body, values)} />
            </div>
            {(missing.length > 0 || manual.length > 0) && (
              <ul className="mt-3 space-y-0.5 border-t border-zinc-200 pt-2 text-xs dark:border-zinc-800">
                {missing.map((name) => (
                  <li key={name} className="text-red-700 dark:text-red-300">
                    {name in PLACEHOLDERS
                      ? `{{${name}}} bu satır için boş: ${PLACEHOLDERS[name as Placeholder].toLowerCase()} yok.`
                      : `{{${name}}} bilinen bir alan değil.`}
                  </li>
                ))}
                {manual.length > 0 && (
                  <li className="text-amber-800 dark:text-amber-200">Göndermeden önce elle doldur: {manual.join(", ")}</li>
                )}
              </ul>
            )}
          </>
        ) : (
          <p className="text-zinc-400">Önizleme için kampanyada bir satır yok.</p>
        )}
      </div>
    </form>
  );
}
