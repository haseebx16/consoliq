# ConsoliQ

KSA-oriented financial consolidation: trial balances → mapping → FX → consolidation → journals → reconciliation / BS / P&L / cash flow → AI variance notes, with RBAC and a hash-chained audit log.

## Stack

- Next.js (App Router) + TypeScript
- Better Auth
- Drizzle ORM + Postgres (Supabase pooler connection strings)
- TanStack Table, ExcelJS, decimal.js
- Optional OpenAI via Vercel AI SDK (heuristic fallback without a key)

## Setup

```bash
cp .env.example .env.local
# Fill DATABASE_URL (transaction pooler :6543), DIRECT_URL (session pooler :5432),
# BETTER_AUTH_SECRET, BETTER_AUTH_URL. Optionally OPENAI_API_KEY.

npm install --legacy-peer-deps
npm run db:migrate
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and complete first-time setup.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Local development |
| `npm run build` / `npm start` | Production build |
| `npm run typecheck` | TypeScript |
| `npm test` | Consolidation engine unit tests |
| `npm run db:generate` | Generate Drizzle migrations |
| `npm run db:migrate` | Apply migrations via `DIRECT_URL` |

## Integrations API

Create tokens under **Administration → Integrations & API**.

```http
GET /api/v1/reports?period=2026-01&view=recon
Authorization: Bearer cq_…

POST /api/v1/trial-balances
Authorization: Bearer cq_…
Content-Type: application/json

{
  "entityCode": "HOLD",
  "period": "2026-01",
  "lines": [
    { "code": "1800", "name": "Cash", "debit": 1000, "credit": 0 },
    { "code": "3000", "name": "Share capital", "debit": 0, "credit": 1000 }
  ]
}
```

Report views: `bs` | `pl` | `recon` | `cf`. Period may be a UUID or `YYYY-MM` (normal month / SP0).

Group journals have **ERP export** (Excel) — show the entry; no auto-post to the customer's ERP.

## Special periods

Create SP1–SP3 under Periods for post-close adjustments (SAP-style). Lock the normal month, open SP1, post journals, re-run consolidation.

## Docker

```bash
docker build -t consoliq .
docker run --rm -p 3000:3000 --env-file .env.local consoliq
```

Migrate before first run: `npm run db:migrate`. Set `BETTER_AUTH_URL` to the public HTTPS origin in production.

## Roles (SoD)

| Role | Typical use |
| --- | --- |
| Admin | Users, structure, CoA, FX, periods, API tokens |
| Group Controller | Consolidation, journals, AI notes, lock |
| Reviewer | Approve TBs, journals, AI notes (not own drafts) |
| Entity Preparer | Upload/map/submit TBs for assigned entities |
| Viewer | Reports + audit log |

AI never publishes alone — variance notes require human submit + a different reviewer.
