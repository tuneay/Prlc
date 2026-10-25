"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { saveMailboxAction, testMailboxAction, type MailboxFormState, type TestState } from "@/app/mail/actions";
import { MAIL_PRESETS, type ServerSettings } from "@/mail/presets";
import { SubmitButton } from "./buttons";
import { inputClass, primaryButton, secondaryButton } from "./styles";

export type MailboxDefaults = {
  label: string;
  from_name: string;
  from_email: string;
  username: string;
  smtp: ServerSettings;
  imap: ServerSettings;
  daily_limit: number;
  append_sent: boolean;
};

// Hosts where the mailbox's own password works; the big providers want an app password.
const NORMAL_PASSWORD = new Set(["hostinger", "custom"]);

const label = "block text-xs text-zinc-500";

function ServerFields({ kind, value, onChange }: { kind: "smtp" | "imap"; value: ServerSettings; onChange: (v: ServerSettings) => void }) {
  return (
    <fieldset className="grid grid-cols-[1fr_6rem_9rem] gap-2">
      <legend className="mb-1 text-xs font-medium text-zinc-500">{kind === "smtp" ? "SMTP (gönderim)" : "IMAP (gelen kutusu)"}</legend>
      <input
        name={`${kind}_host`}
        value={value.host}
        onChange={(e) => onChange({ ...value, host: e.target.value })}
        placeholder={kind === "smtp" ? "smtp.ornek.com" : "imap.ornek.com"}
        className={inputClass}
        required
      />
      <input
        name={`${kind}_port`}
        type="number"
        value={value.port}
        onChange={(e) => onChange({ ...value, port: Number(e.target.value) })}
        className={inputClass}
        required
      />
      <select
        name={`${kind}_secure`}
        value={String(value.secure)}
        onChange={(e) => onChange({ ...value, secure: e.target.value === "true" })}
        className={inputClass}
      >
        <option value="true">TLS</option>
        <option value="false">STARTTLS</option>
      </select>
    </fieldset>
  );
}

/**
 * Connects a mailbox with an app password. The connection is tested on both servers before anything is saved;
 * the password goes to the server once and is stored encrypted. Re-saving an address updates it.
 */
export function MailboxForm({ initial }: { initial?: MailboxDefaults }) {
  const [state, action, pending] = useActionState<MailboxFormState, FormData>(saveMailboxAction, null);
  const password = useRef<HTMLInputElement>(null);
  // Only the password is cleared after a save; a failed test keeps everything the user typed.
  useEffect(() => {
    if (state?.ok && password.current) password.current.value = "";
  }, [state]);
  // Submitted by hand rather than <form action>: React resets a form after its action, which would also show
  // the controlled selects (provider, TLS) at their first option while their state says otherwise.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };
  const [presetKey, setPresetKey] = useState(initial ? "custom" : MAIL_PRESETS[0].key);
  const preset = MAIL_PRESETS.find((p) => p.key === presetKey)!;
  const [smtp, setSmtp] = useState(initial?.smtp ?? preset.smtp);
  const [imap, setImap] = useState(initial?.imap ?? preset.imap);
  const [fromEmail, setFromEmail] = useState(initial?.from_email ?? "");
  const [username, setUsername] = useState(initial?.username ?? "");
  const [usernameEdited, setUsernameEdited] = useState(Boolean(initial));
  const [appendSent, setAppendSent] = useState(initial?.append_sent ?? preset.appendSent);

  return (
    <form onSubmit={submit} className="space-y-3">
      {!initial && (
        <label className={label}>
          Sağlayıcı
          <select
            value={presetKey}
            onChange={(e) => {
              const next = MAIL_PRESETS.find((p) => p.key === e.target.value)!;
              setPresetKey(next.key);
              setSmtp(next.smtp);
              setImap(next.imap);
              setAppendSent(next.appendSent);
            }}
            className={`mt-1 ${inputClass}`}
          >
            {MAIL_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!initial && (
        <p className="text-xs text-zinc-500">
          {preset.help}{" "}
          {preset.url && (
            <a href={preset.url} target="_blank" rel="noreferrer" className="underline">
              {NORMAL_PASSWORD.has(preset.key) ? "Paneli aç" : "Uygulama şifresi oluştur"}
            </a>
          )}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Gönderen adı (alıcı bunu görür)
          <input name="from_name" defaultValue={initial?.from_name} placeholder="Tuna Akgün" className={`mt-1 ${inputClass}`} required />
        </label>
        <label className={label}>
          E-posta adresi
          <input
            name="from_email"
            type="email"
            value={fromEmail}
            readOnly={Boolean(initial)}
            onChange={(e) => {
              setFromEmail(e.target.value);
              if (!usernameEdited) setUsername(e.target.value);
            }}
            placeholder="tuna@upvera.co"
            className={`mt-1 font-mono ${inputClass} ${initial ? "opacity-70" : ""}`}
            required
          />
        </label>
        <label className={label}>
          Kullanıcı adı (çoğunlukla e-posta adresin)
          <input
            name="username"
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setUsernameEdited(true);
            }}
            autoComplete="off"
            className={`mt-1 font-mono ${inputClass}`}
            required
          />
        </label>
        <label className={label}>
          {NORMAL_PASSWORD.has(presetKey) ? "Şifre" : "Uygulama şifresi"}
          <input
            ref={password}
            name="password"
            type="password"
            autoComplete="new-password"
            placeholder={
              initial
                ? "Değişmeyecekse boş bırak"
                : NORMAL_PASSWORD.has(presetKey)
                  ? "Posta kutusunun şifresi"
                  : "Hesap şifren değil, uygulama şifresi"
            }
            className={`mt-1 font-mono ${inputClass}`}
            required={!initial}
          />
        </label>
      </div>

      <details open={presetKey === "custom"}>
        <summary className="cursor-pointer text-xs text-zinc-500">
          Sunucu ayarları: {smtp.host || "—"}:{smtp.port} · {imap.host || "—"}:{imap.port}
        </summary>
        <div className="mt-2 space-y-2">
          <ServerFields kind="smtp" value={smtp} onChange={setSmtp} />
          <ServerFields kind="imap" value={imap} onChange={setImap} />
          <label className="flex items-start gap-2 text-xs text-zinc-600 dark:text-zinc-400">
            <input
              type="checkbox"
              name="append_sent"
              value="true"
              checked={appendSent}
              onChange={(e) => setAppendSent(e.target.checked)}
              className="mt-0.5"
            />
            Gönderilenleri bu kutunun Gönderilenler klasörüne de kaydet. Gmail ve Microsoft 365 bunu kendisi yapar; Hostinger,
            cPanel ve çoğu sunucu yapmaz.
          </label>
          <p className="text-xs text-zinc-400">
            465 ve 993 doğrudan TLS, 587 STARTTLS kullanır. Şifresiz bağlantıya yalnızca bu bilgisayardaki test sunucusu için izin
            verilir.
          </p>
        </div>
      </details>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>
          Etiket (isteğe bağlı)
          <input name="label" defaultValue={initial?.label} placeholder="Upvera · Tuna" className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Günlük limit (son 24 saat)
          <input
            name="daily_limit"
            type="number"
            min={1}
            max={500}
            defaultValue={initial?.daily_limit ?? 30}
            className={`mt-1 ${inputClass}`}
            required
          />
        </label>
      </div>
      <p className="text-xs text-zinc-400">Yeni bir posta kutusu ya da alan adı için günde 20–30 ile başla; yanıtlar geldikçe artır.</p>

      {state && (
        <div className={`text-sm ${state.ok ? "text-emerald-700 dark:text-emerald-300" : "text-red-700 dark:text-red-300"}`}>
          <p>{state.message}</p>
          {state.smtp && <p className="text-xs">SMTP: {state.smtp}</p>}
          {state.imap && <p className="text-xs">IMAP: {state.imap}</p>}
        </div>
      )}
      <button disabled={pending} className={primaryButton}>
        {pending ? "Bağlantı deneniyor…" : initial ? "Test et ve güncelle" : "Test et ve kaydet"}
      </button>
    </form>
  );
}

/** Logs in to both servers again with the stored password and shows the outcome. */
export function TestMailboxButton({ id }: { id: number }) {
  const [state, action] = useActionState<TestState>(() => testMailboxAction(id), null);
  return (
    <form action={action} className="inline-flex flex-wrap items-center gap-2">
      <SubmitButton pendingLabel="Deneniyor…" className={secondaryButton}>
        Bağlantıyı test et
      </SubmitButton>
      {state &&
        (state.smtp || state.imap ? (
          <span className="text-xs text-red-700 dark:text-red-300">
            {state.smtp && `SMTP: ${state.smtp} `}
            {state.imap && `IMAP: ${state.imap}`}
          </span>
        ) : (
          <span className="text-xs text-emerald-700 dark:text-emerald-300">SMTP ve IMAP çalışıyor.</span>
        ))}
    </form>
  );
}
