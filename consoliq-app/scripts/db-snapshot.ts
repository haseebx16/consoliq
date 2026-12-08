import { config } from "dotenv";
config({ path: ".env.local" });
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);

  const orgs = await sql`select name, presentation_currency from organizations`;
  const users = await sql`select email, name from "user" order by email`;
  const members = await sql`
    select u.email, m.role, m.active
    from memberships m join "user" u on u.id = m.user_id
    order by u.email
  `;
  const ents = await sql`select code, name, functional_currency, ownership_pct from entities order by code`;
  const periods = await sql`
    select year, month, special_period, status
    from periods order by year desc, month desc, special_period desc
  `;
  const ga = await sql`select count(*)::int as n from group_accounts`;
  const fx = await sql`select currency, closing, average from fx_rates`;
  const tbs = await sql`
    select e.code, p.year, p.month, p.special_period, tb.status, tb.file_name
    from trial_balances tb
    join entities e on e.id = tb.entity_id
    join periods p on p.id = tb.period_id
    order by p.year, p.month, e.code
  `;
  const runs = await sql`
    select p.year, p.month, p.special_period, r.preview, r.created_at,
      (select count(*)::int from consolidation_lines cl where cl.run_id = r.id) as lines
    from consolidation_runs r
    join periods p on p.id = r.period_id
    order by r.created_at desc
    limit 10
  `;
  const journals = await sql`
    select number, description, status from journals order by number desc limit 5
  `;
  const notes = await sql`select status, left(content, 80) as content from ai_notes order by created_at desc limit 5`;
  const tokens = await sql`
    select name, token_prefix, scopes, revoked_at is not null as revoked
    from api_tokens order by created_at desc
  `;
  const audit = await sql`select count(*)::int as n from audit_log`;

  console.log(
    JSON.stringify(
      {
        orgs,
        users,
        members,
        entities: ents,
        periods,
        groupAccounts: ga[0]?.n,
        fxRates: fx,
        trialBalances: tbs,
        recentConsolidationRuns: runs,
        journals,
        aiNotes: notes,
        apiTokens: tokens,
        auditLogRows: audit[0]?.n,
      },
      null,
      2,
    ),
  );
  await sql.end();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
