import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);
  const rows = await sql`
    update trial_balances tb
    set status = 'draft', reviewed_by = null, reviewed_at = null, review_comment = null
    from entities e
    where tb.entity_id = e.id and e.code = 'PKCO' and tb.status = 'approved'
    returning tb.id, e.code
  `;
  console.log(rows);
  await sql.end();
}

main();
