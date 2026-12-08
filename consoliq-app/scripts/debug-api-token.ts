import { config } from "dotenv";
config({ path: ".env.local" });
import { createHash } from "crypto";
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!);
  const tokens = await sql`
    select id, name, token_prefix, scopes, revoked_at, created_at
    from api_tokens
    order by created_at desc
    limit 5
  `;
  console.log(tokens);

  // Mint a fresh token the same way the app does and insert for a clean test
  const raw = `cq_${require("crypto").randomBytes(24).toString("base64url")}`;
  const hash = createHash("sha256").update(raw).digest("hex");
  console.log({ rawLen: raw.length, prefix: raw.slice(0, 10), hash: hash.slice(0, 12) });
  await sql.end();
}

main();
