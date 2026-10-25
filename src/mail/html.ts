import sanitizeHtml from "sanitize-html";

// Incoming HTML email, made safe to show. What's left is shown in a sandboxed iframe with a CSP that allows no
// scripts and no remote loads (see srcdoc.ts), so this is the first of two walls, not the only one.
//
// Remote images are how senders see that an email was opened, so they're held back: their address moves to
// data-prlc-src and only becomes src when the user asks. Anything else that could load from the network
// (CSS url(), <link>, <style>, background attributes, srcset, media) is dropped.

/** Values that can't fetch anything: no url(), image(), image-set(), expression(). */
const SAFE_VALUE = /^(?!.*\b(url|image|image-set|-webkit-image-set|cross-fade|element|paint|expression)\s*\()[#\w\s.,%()'"/+!-]*$/i;

const STYLE_PROPERTIES = [
  "color", "background-color", "font", "font-family", "font-size", "font-weight", "font-style", "line-height",
  "letter-spacing", "text-align", "text-decoration", "text-transform", "white-space", "vertical-align", "direction",
  "width", "min-width", "max-width", "height", "min-height", "max-height", "display", "float", "clear",
  "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left",
  "border", "border-top", "border-right", "border-bottom", "border-left", "border-color", "border-style",
  "border-width", "border-radius", "border-collapse", "border-spacing", "table-layout", "list-style-type",
];

const TABLE_ATTRS = ["width", "height", "align", "valign", "bgcolor", "border", "cellpadding", "cellspacing", "colspan", "rowspan"];

export function sanitizeEmailHtml(html: string, inlineImages: Map<string, string>): { html: string; remoteImages: number } {
  let remoteImages = 0;
  const clean = sanitizeHtml(html, {
    allowedTags: [
      "a", "abbr", "address", "b", "blockquote", "br", "caption", "center", "cite", "code", "col", "colgroup", "dd",
      "del", "div", "dl", "dt", "em", "font", "h1", "h2", "h3", "h4", "h5", "h6", "hr", "i", "img", "ins", "kbd", "li",
      "mark", "ol", "p", "pre", "q", "s", "small", "span", "strike", "strong", "sub", "sup", "table", "tbody", "td",
      "tfoot", "th", "thead", "tr", "u", "ul",
    ],
    allowedAttributes: {
      "*": ["style", "dir", "lang", "title", "align"],
      a: ["href", "name", "target", "rel"],
      img: ["src", "data-prlc-src", "alt", "width", "height"],
      font: ["color", "size", "face"],
      table: TABLE_ATTRS,
      td: TABLE_ATTRS,
      th: TABLE_ATTRS,
      tr: TABLE_ATTRS,
      col: ["width", "span"],
      colgroup: ["width", "span"],
      ol: ["start", "type"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["data"] },
    allowedStyles: { "*": Object.fromEntries(STYLE_PROPERTIES.map((p) => [p, [SAFE_VALUE]])) },
    // Dropped together with their contents, so CSS or script source doesn't show up as text.
    nonTextTags: ["style", "script", "textarea", "option", "noscript", "title", "head"],
    transformTags: {
      a: (tagName, attribs) => ({ tagName, attribs: { ...attribs, target: "_blank", rel: "noopener noreferrer nofollow" } }),
      img: (tagName, attribs) => {
        const src = (attribs.src ?? "").trim();
        const rest = { ...attribs };
        delete rest.src;
        delete rest["data-prlc-src"];
        if (/^cid:/i.test(src)) {
          const data = inlineImages.get(src.slice(4).replace(/^<|>$/g, ""));
          return { tagName, attribs: data ? { ...rest, src: data } : rest };
        }
        if (/^data:image\/(png|jpe?g|gif|webp);/i.test(src)) return { tagName, attribs: { ...rest, src } };
        if (/^https?:\/\//i.test(src)) {
          remoteImages++;
          return { tagName, attribs: { ...rest, "data-prlc-src": src } };
        }
        return { tagName, attribs: rest };
      },
    },
  });
  return { html: clean, remoteImages };
}
