import path from "node:path";
import ExcelJS from "exceljs";

type Row = [string, string, number, number, string];

async function writeTb(filename: string, rows: Row[]) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Trial balance");
  ws.columns = [
    { header: "Account code", key: "code", width: 16 },
    { header: "Account name", key: "name", width: 42 },
    { header: "Debit", key: "debit", width: 18 },
    { header: "Credit", key: "credit", width: 18 },
    { header: "Partner entity code", key: "partner", width: 22 },
  ];
  ws.getRow(1).font = { bold: true };
  for (const r of rows) {
    ws.addRow({ code: r[0], name: r[1], debit: r[2], credit: r[3], partner: r[4] || "" });
  }
  const dr = rows.reduce((s, r) => s + r[2], 0);
  const cr = rows.reduce((s, r) => s + r[3], 0);
  if (Math.abs(dr - cr) > 0.001) {
    throw new Error(`${filename} out of balance: Dr ${dr} vs Cr ${cr}`);
  }
  const out = path.join("samples", filename);
  await wb.xlsx.writeFile(out);
  console.log(`wrote ${out} (Dr ${dr} = Cr ${cr})`);
}

async function main() {
  // HOLD — parent. Clean IC with EAST (300k). Dispute with WEST (HOLD 500k receivable vs WEST 450k payable).
  await writeTb("tb-HOLD.xlsx", [
    ["1000", "Property, plant and equipment", 2_000_000, 0, ""],
    ["1300", "Investment in subsidiaries", 3_000_000, 0, ""],
    ["1500", "Inventories", 500_000, 0, ""],
    ["1600", "Trade receivables", 800_000, 0, ""],
    ["1650", "Intercompany receivables", 300_000, 0, "EAST"],
    ["1650", "Intercompany receivables", 500_000, 0, "WEST"],
    ["1800", "Cash and cash equivalents", 1_200_000, 0, ""],
    ["5000", "Cost of revenue", 1_500_000, 0, ""],
    ["6000", "Salaries and employee benefits", 400_000, 0, ""],
    ["6200", "General and administrative expenses", 200_000, 0, ""],
    ["2500", "Trade payables", 0, 400_000, ""],
    ["2600", "Accruals and other payables", 0, 100_000, ""],
    ["3000", "Share capital", 0, 5_000_000, ""],
    ["3200", "Retained earnings", 0, 1_000_000, ""],
    ["4000", "Revenue", 0, 3_500_000, ""],
    ["4100", "Intercompany revenue", 0, 300_000, "EAST"],
    ["4100", "Intercompany revenue", 0, 100_000, "WEST"],
  ]);

  // EAST — matches HOLD on 300k. Dispute with SOUTH (EAST 200k receivable vs SOUTH 180k payable).
  await writeTb("tb-EAST.xlsx", [
    ["1000", "Property, plant and equipment", 1_000_000, 0, ""],
    ["1500", "Inventories", 400_000, 0, ""],
    ["1600", "Trade receivables", 500_000, 0, ""],
    ["1650", "Intercompany receivables", 200_000, 0, "SOUTH"],
    ["1800", "Cash and cash equivalents", 600_000, 0, ""],
    ["5000", "Cost of revenue", 800_000, 0, ""],
    ["5100", "Intercompany cost of revenue", 300_000, 0, "HOLD"],
    ["6000", "Salaries and employee benefits", 200_000, 0, ""],
    ["6200", "General and administrative expenses", 100_000, 0, ""],
    ["2500", "Trade payables", 0, 300_000, ""],
    ["2550", "Intercompany payables", 0, 300_000, "HOLD"],
    ["2600", "Accruals and other payables", 0, 100_000, ""],
    ["3000", "Share capital", 0, 1_500_000, ""],
    ["3200", "Retained earnings", 0, 400_000, ""],
    ["4000", "Revenue", 0, 1_500_000, ""],
  ]);

  // WEST — IC payable to HOLD 450k (HOLD has 500k) → dispute #1. IC CoR 100k matches HOLD IC revenue.
  await writeTb("tb-WEST.xlsx", [
    ["1000", "Property, plant and equipment", 800_000, 0, ""],
    ["1500", "Inventories", 300_000, 0, ""],
    ["1600", "Trade receivables", 400_000, 0, ""],
    ["1800", "Cash and cash equivalents", 500_000, 0, ""],
    ["5000", "Cost of revenue", 700_000, 0, ""],
    ["5100", "Intercompany cost of revenue", 100_000, 0, "HOLD"],
    ["6000", "Salaries and employee benefits", 150_000, 0, ""],
    ["6200", "General and administrative expenses", 100_000, 0, ""],
    ["2500", "Trade payables", 0, 200_000, ""],
    ["2550", "Intercompany payables", 0, 450_000, "HOLD"],
    ["2600", "Accruals and other payables", 0, 50_000, ""],
    ["3000", "Share capital", 0, 1_000_000, ""],
    ["3200", "Retained earnings", 0, 250_000, ""],
    ["4000", "Revenue", 0, 1_100_000, ""],
  ]);

  // SOUTH — IC payable to EAST 180k (EAST has 200k) → dispute #2.
  await writeTb("tb-SOUTH.xlsx", [
    ["1000", "Property, plant and equipment", 600_000, 0, ""],
    ["1500", "Inventories", 250_000, 0, ""],
    ["1600", "Trade receivables", 300_000, 0, ""],
    ["1800", "Cash and cash equivalents", 400_000, 0, ""],
    ["5000", "Cost of revenue", 500_000, 0, ""],
    ["6000", "Salaries and employee benefits", 120_000, 0, ""],
    ["6200", "General and administrative expenses", 80_000, 0, ""],
    ["2500", "Trade payables", 0, 150_000, ""],
    ["2550", "Intercompany payables", 0, 180_000, "EAST"],
    ["2600", "Accruals and other payables", 0, 50_000, ""],
    ["3000", "Share capital", 0, 800_000, ""],
    ["3200", "Retained earnings", 0, 200_000, ""],
    ["4000", "Revenue", 0, 870_000, ""],
  ]);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
