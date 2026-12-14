import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const CLIENT_VERSION = 6;
const globalForDb = globalThis as unknown as {
  pgClient?: ReturnType<typeof postgres>;
  pgClientVersion?: number;
};

if (globalForDb.pgClient && globalForDb.pgClientVersion !== CLIENT_VERSION) {
  void globalForDb.pgClient.end({ timeout: 1 });
  globalForDb.pgClient = undefined;
}

// Next.js is a long-lived process. Use the session pooler (DIRECT_URL / :5432) so
// we don't burn transaction-pooler slots and trip statement timeouts on tiny queries.
const url = process.env.DIRECT_URL || process.env.DATABASE_URL!;

const client =
  globalForDb.pgClient ??
  postgres(url, {
    prepare: false,
    max: 3,
    idle_timeout: 20,
    connect_timeout: 10,
    max_lifetime: 60 * 10,
  });

if (process.env.NODE_ENV !== "production") {
  globalForDb.pgClient = client;
  globalForDb.pgClientVersion = CLIENT_VERSION;
}

export const db = drizzle(client, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
