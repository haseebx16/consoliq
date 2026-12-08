import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);
  const rows = await sql`
    select ea.code, tbl.debit, tbl.credit
    from trial_balance_lines tbl
    join entity_accounts ea on ea.id = tbl.entity_account_id
    where tbl.trial_balance_id = '0cf9d003-c64f-4bbb-b6f7-d4eb4f47495d'
      and ea.code = '1000'
  `;
  console.log(rows);
  await sql.end();
}

main();
