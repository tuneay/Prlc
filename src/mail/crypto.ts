import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// Mailbox passwords are stored as "v1.<iv>.<tag>.<ciphertext>" (base64url), AES-256-GCM keyed by PRLC_SECRET_KEY.
// The key never reaches the database, and the plain password never leaves the server.

const VERSION = "v1";

function secretKey(): Buffer {
  const raw = process.env.PRLC_SECRET_KEY?.trim();
  if (!raw) throw new Error("PRLC_SECRET_KEY is not set. Generate one with `openssl rand -base64 32` into .env.local.");
  const key = /^[0-9a-f]{64}$/i.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("PRLC_SECRET_KEY must be 32 bytes, e.g. `openssl rand -base64 32`.");
  return key;
}

export function hasSecretKey() {
  try {
    secretKey();
    return true;
  } catch {
    return false;
  }
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secretKey(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

export function decryptSecret(stored: string): string {
  const [version, iv, tag, data] = stored.split(".");
  if (version !== VERSION || !iv || !tag || !data) throw new Error("Unknown secret format.");
  try {
    const decipher = createDecipheriv("aes-256-gcm", secretKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    // Wrong or rotated key. Don't echo anything about the ciphertext.
    throw new Error("The mailbox password can't be decrypted with this PRLC_SECRET_KEY. Connect the mailbox again.");
  }
}
