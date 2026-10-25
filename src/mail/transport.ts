import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";

/** What it takes to log in to a mailbox. `secret` is the decrypted app password; never log or return it. */
export type Connection = {
  username: string;
  secret: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: boolean;
  imap_host: string;
  imap_port: number;
  imap_secure: boolean;
  /** Its domain is the SMTP greeting (HELO), instead of this computer's name. */
  from_email?: string;
};

// Plain-text connections are only allowed to this machine (the local test server).
const isLocal = (host: string) => ["localhost", "127.0.0.1", "::1"].includes(host) || host.endsWith(".localhost");

export function smtpTransport(c: Connection) {
  return nodemailer.createTransport({
    host: c.smtp_host,
    port: c.smtp_port,
    secure: c.smtp_secure,
    // Port 587 and friends: insist on STARTTLS so the password never crosses the network in clear.
    requireTLS: !c.smtp_secure && !isLocal(c.smtp_host),
    auth: { user: c.username, pass: c.secret },
    name: c.from_email?.split("@")[1],
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 60_000,
    logger: false,
    debug: false,
  });
}

export function imapClient(c: Connection) {
  const client = new ImapFlow({
    host: c.imap_host,
    port: c.imap_port,
    secure: c.imap_secure,
    doSTARTTLS: !c.imap_secure && !isLocal(c.imap_host) ? true : undefined,
    auth: { user: c.username, pass: c.secret },
    logger: false,
    disableAutoIdle: true,
    connectionTimeout: 20_000,
    greetingTimeout: 15_000,
    socketTimeout: 120_000,
  });
  // Socket errors are also emitted as events; without a listener they would crash the process.
  client.on("error", () => {});
  return client;
}

type MailError = Error & {
  code?: string;
  responseCode?: number;
  response?: string;
  authenticationFailed?: boolean;
  serverResponseCode?: string;
};

/** True for errors that mean the login itself was refused. */
export function isAuthError(err: unknown) {
  const e = err as MailError;
  return (
    e?.code === "EAUTH" ||
    e?.authenticationFailed === true ||
    e?.serverResponseCode === "AUTHENTICATIONFAILED" ||
    e?.responseCode === 535
  );
}

/** True for SMTP answers that won't change on retry: 5xx, or a rejected recipient. */
export function isPermanentSmtpError(err: unknown) {
  const e = err as MailError;
  return (e?.responseCode ?? 0) >= 500 || e?.code === "EENVELOPE" || e?.code === "EMESSAGE";
}

/** A short Turkish explanation for the panel. The server's own answer is kept, since it's usually the clue. */
export function describeError(err: unknown): string {
  const e = err as MailError;
  const server = (e?.response ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (isAuthError(e)) {
    return `Giriş reddedildi: kullanıcı adı ya da uygulama şifresi yanlış${server ? ` (${server})` : ""}.`;
  }
  switch (e?.code) {
    case "ENOTFOUND":
    case "EDNS":
      return "Sunucu adı bulunamadı. Sunucu adresini kontrol et.";
    case "ECONNREFUSED":
      return "Sunucu bağlantıyı reddetti. Port doğru mu?";
    case "ETIMEDOUT":
    case "ECONNECTION":
    case "ESOCKET":
    case "CONNECT_TIMEOUT":
    case "GREETING_TIMEOUT":
      return `Sunucuya bağlanılamadı (${e.code}). Sunucu adresini, portu ve TLS ayarını kontrol et.`;
    case "ETLS":
      return "TLS kurulamadı. 465/993 için \"TLS\", 587/143 için STARTTLS seçili olmalı.";
  }
  const message = (e?.message ?? String(err)).replace(/\s+/g, " ").trim();
  return (server && !message.includes(server) ? `${message} (${server})` : message).slice(0, 300);
}

/** Logs in to both servers. Returns a problem per server, or nulls when both work. */
export async function testConnection(c: Connection): Promise<{ smtp: string | null; imap: string | null }> {
  const smtp = (async () => {
    const transport = smtpTransport(c);
    try {
      await transport.verify();
      return null;
    } catch (err) {
      return describeError(err);
    } finally {
      transport.close();
    }
  })();
  const imap = (async () => {
    const client = imapClient(c);
    try {
      await client.connect();
      await client.status("INBOX", { messages: true });
      await client.logout();
      return null;
    } catch (err) {
      client.close();
      return describeError(err);
    }
  })();
  return { smtp: await smtp, imap: await imap };
}
