// The document a sanitized email is shown in. No server code, so the message view builds it in the browser.

/**
 * A full HTML document for an iframe's srcdoc. The CSP allows inline styles and data: images only; with
 * `showImages` it also allows remote images, and the held-back image addresses become real src attributes.
 */
export function emailSrcdoc(sanitizedHtml: string, showImages: boolean) {
  const body = showImages ? sanitizedHtml.replaceAll(' data-prlc-src="', ' src="') : sanitizedHtml;
  const csp = `default-src 'none'; style-src 'unsafe-inline'; font-src data:; img-src data:${showImages ? " https: http:" : ""}`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>html,body{margin:0}body{padding:12px 14px;font:14px/1.55 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#18181b;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%!important}pre{white-space:pre-wrap}blockquote{margin:0 0 0 8px;padding-left:10px;border-left:2px solid #d4d4d8;color:#52525b}</style></head><body>${body}</body></html>`;
}
