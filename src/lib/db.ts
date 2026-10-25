import postgres from "postgres";

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
}

// Next.js dev reloads modules on every change; keep one pool across reloads.
const globalForDb = globalThis as unknown as { sql?: postgres.Sql };

export const sql = globalForDb.sql ?? postgres(url, { max: 8, onnotice: () => {} });

if (process.env.NODE_ENV !== "production") globalForDb.sql = sql;
