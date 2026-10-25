"use client";

import { useEffect, useRef, useState } from "react";
import { setSeenAction } from "@/app/mail/actions";
import { splitQuoted } from "@/mail/classify";
import { emailSrcdoc } from "@/mail/srcdoc";

const URL_RE = /(https?:\/\/[^\s<>"')\]]+)/g;

/** Plain text with its web addresses clickable. */
function LinkedText({ text }: { text: string }) {
  return text.split(URL_RE).map((part, i) =>
    i % 2 === 1 ? (
      <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow" className="text-blue-700 underline dark:text-blue-300">
        {part}
      </a>
    ) : (
      part
    ),
  );
}

/** Plain text with the quoted history ("On … wrote:", "> …") folded away. */
function PlainText({ text }: { text: string }) {
  if (!text) return <p className="text-sm text-zinc-400">(metin yok)</p>;
  const { fresh, quoted } = splitQuoted(text);
  return (
    <div className="text-sm leading-relaxed whitespace-pre-wrap text-zinc-800 dark:text-zinc-200">
      <LinkedText text={fresh || text} />
      {fresh && quoted && (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-zinc-400">Alıntıyı göster</summary>
          <div className="mt-1 text-zinc-500">
            <LinkedText text={quoted} />
          </div>
        </details>
      )}
    </div>
  );
}

/**
 * The message body. HTML is shown in a sandboxed iframe: no scripts, no forms, and a CSP that blocks every
 * remote load. Remote images stay off until the user turns them on for this message, since loading them tells
 * the sender the email was opened.
 */
export function EmailBody({ html, text, remoteImages }: { html: string | null; text: string; remoteImages: number }) {
  const [mode, setMode] = useState<"html" | "text">(html ? "html" : "text");
  const [showImages, setShowImages] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);

  // Grow the frame to its content. The srcdoc can finish loading before hydration, so a load listener alone
  // would miss it; the observer also catches images that arrive after "show images".
  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    let observer: ResizeObserver | undefined;
    const fit = () => {
      const doc = iframe.contentDocument;
      if (!doc?.documentElement) return;
      iframe.style.height = `${doc.documentElement.scrollHeight + 4}px`;
      // The frame's own ResizeObserver, so it watches its own document.
      const Observer = (iframe.contentWindow as (Window & typeof globalThis) | null)?.ResizeObserver;
      if (!observer && Observer && doc.body) {
        const watch = new Observer(() => {
          iframe.style.height = `${doc.documentElement.scrollHeight + 4}px`;
        });
        watch.observe(doc.body);
        observer = watch;
      }
    };
    const onLoad = () => {
      observer?.disconnect();
      observer = undefined;
      fit();
    };
    if (iframe.contentDocument?.readyState === "complete") fit();
    iframe.addEventListener("load", onLoad);
    return () => {
      iframe.removeEventListener("load", onLoad);
      observer?.disconnect();
    };
  }, [mode, showImages]);

  return (
    <div className="space-y-2">
      {(html || remoteImages > 0) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
          {html && text && (
            <span className="inline-flex overflow-hidden rounded-md border border-zinc-300 dark:border-zinc-700">
              {(["html", "text"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2 py-0.5 ${mode === m ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900" : ""}`}
                >
                  {m === "html" ? "Biçimli" : "Düz metin"}
                </button>
              ))}
            </span>
          )}
          {mode === "html" && remoteImages > 0 && !showImages && (
            <span className="flex flex-wrap items-center gap-2 rounded-md bg-amber-50 px-2 py-1 text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              {remoteImages} uzak resim engellendi; açmak göndericiye e-postayı okuduğunu bildirebilir.
              <button type="button" onClick={() => setShowImages(true)} className="font-medium underline">
                Resimleri göster
              </button>
            </span>
          )}
        </div>
      )}
      {mode === "html" && html ? (
        <iframe
          ref={frame}
          title="E-posta içeriği"
          // Same origin only so the height can be measured; without allow-scripts nothing inside can run.
          sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
          srcDoc={emailSrcdoc(html, showImages)}
          className="h-96 w-full rounded-md border border-zinc-200 bg-white dark:border-zinc-800"
        />
      ) : (
        <PlainText text={text} />
      )}
    </div>
  );
}

/** Marks an unread message read once it's actually on screen (not when a link to it is prefetched). */
export function MarkSeen({ box, path, uid }: { box: number; path: string; uid: number }) {
  useEffect(() => {
    void setSeenAction(box, path, uid, true);
  }, [box, path, uid]);
  return null;
}
