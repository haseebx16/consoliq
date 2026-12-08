import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);
  const users = await sql`select email, name from "user" limit 10`;
  const orgs = await sql`select name from organizations limit 5`;
  console.log(JSON.stringify({ users, orgs }, null, 2));
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
