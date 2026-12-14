import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const CLIENT_VERSION = 4;
const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
  pgClientVersion?: number;
};

if (globalForDb.pgClient && globalForDb.pgClientVersion !== CLIENT_VERSION) {
  void globalForDb.pgClient.end({ timeout: 1 });
  globalForDb.pgClient = undefined;
}

// Prefer the transaction pooler (DATABASE_URL / :6543). Session mode (:5432) is easy to
// exhaust on Supabase free tier (EMAXCONNSESSION / pool_size ~15) when Next hot-reloads
// or Vercel + local share the same project.
const url = process.env.DATABASE_URL || process.env.DIRECT_URL!;

const client =
  globalForDb.pgClient ??
  postgres(url, {
    prepare: false,
    max: 1,
    idle_timeout: 10,
    connect_timeout: 8,
    max_lifetime: 60 * 5,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgClient = client;
  globalForDb.pgClientVersion = CLIENT_VERSION;
}

export const db = drizzle(client, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
