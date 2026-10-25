import type { NextRequest } from "next/server";
import { downloadAttachment } from "@/mail/reader";

// Downloads one attachment, read from IMAP on demand. Always served as a download, never shown inline, so an
// HTML or SVG attachment can't run on the panel's origin.
export async function GET(request: NextRequest) {
  const p = request.nextUrl.searchParams;
  const box = Number(p.get("box"));
  const uid = Number(p.get("uid"));
  const path = p.get("path") ?? "";
  const part = p.get("part") ?? "";
  if (!Number.isInteger(box) || !Number.isInteger(uid) || !path || !/^[\d.]+$/.test(part)) {
    return new Response("Geçersiz istek", { status: 400 });
  }
  const file = await downloadAttachment(box, path, uid, part).catch(() => null);
  if (!file) return new Response("Ek bulunamadı", { status: 404 });
  const name = file.filename.replace(/[\r\n"]/g, "_");
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Content-Length": String(file.data.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
