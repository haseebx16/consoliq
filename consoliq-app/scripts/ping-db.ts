import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function ping(label: string, url?: string) {
  if (!url) {
    console.log(label, "missing");
    return;
  }
  const start = Date.now();
  const sql = postgres(url, { max: 1, prepare: false, connect_timeout: 8 });
  try {
    await sql`select 1 as ok`;
    console.log(label, "OK in", Date.now() - start, "ms");
  } catch (e) {
    console.log(label, "FAIL in", Date.now() - start, "ms", e);
  } finally {
    await sql.end({ timeout: 2 });
  }
}

async function main() {
  await ping("DATABASE_URL :6543", process.env.DATABASE_URL);
  await ping("DIRECT_URL :5432", process.env.DIRECT_URL);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
