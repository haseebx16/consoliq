import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function main() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) throw new Error("No DATABASE_URL / DIRECT_URL");
  console.log("host:", url.replace(/:[^:@]+@/, ":****@"));
  const sql = postgres(url, { max: 1 });
  try {
    const tables = await sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE'
      order by table_name
    `;
    console.log(
      "tables:",
      tables.map((t) => t.table_name).join(", ") || "(none)",
    );
    console.log(
      "has organizations:",
      tables.some((t) => t.table_name === "organizations"),
    );
    try {
      const orgs = await sql`select id from organizations limit 1`;
      console.log("select organizations: OK", orgs.length, "rows");
    } catch (e) {
      console.log("select organizations: FAIL", e);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
