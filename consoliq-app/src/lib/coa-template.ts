import type { cashFlowClassEnum, systemTagEnum } from "@/db/schema";

type AccountType = "asset" | "liability" | "equity" | "revenue" | "expense";
type SystemTag = (typeof systemTagEnum.enumValues)[number];
type CashFlowClass = (typeof cashFlowClassEnum.enumValues)[number];

export type TemplateAccount = {
  code: string;
  name: string;
  type: AccountType;
  category: string;
  isIntercompany?: boolean;
  systemTag?: SystemTag;
  cashFlowClass?: CashFlowClass;
};

export const DEFAULT_RATE_TYPE: Record<AccountType, "closing" | "average" | "historical"> = {
  asset: "closing",
  liability: "closing",
  equity: "historical",
  revenue: "average",
  expense: "average",
};

export const SYSTEM_TAG_LABELS: Record<SystemTag, string> = {
  investment_in_subsidiaries: "Investment in subsidiaries",
  share_capital: "Share capital",
  retained_earnings: "Retained earnings",
  translation_reserve: "Translation reserve (OCI)",
  nci_equity: "Non-controlling interest (equity)",
  nci_profit: "Profit attributable to NCI",
  goodwill: "Goodwill",
  ic_difference: "Intercompany differences (suspense)",
};

/** Starter group chart of accounts aligned to IFRS statement captions. */
export const IFRS_STARTER_CHART: TemplateAccount[] = [
  { code: "1000", name: "Property, plant and equipment", type: "asset", category: "Non-current assets", cashFlowClass: "investing" },
  { code: "1100", name: "Right-of-use assets", type: "asset", category: "Non-current assets", cashFlowClass: "investing" },
  { code: "1200", name: "Intangible assets", type: "asset", category: "Non-current assets", cashFlowClass: "investing" },
  { code: "1250", name: "Goodwill", type: "asset", category: "Non-current assets", systemTag: "goodwill", cashFlowClass: "investing" },
  {
    code: "1300",
    name: "Investment in subsidiaries",
    type: "asset",
    category: "Non-current assets",
    systemTag: "investment_in_subsidiaries",
    cashFlowClass: "investing",
  },
  { code: "1350", name: "Investment in associates and joint ventures", type: "asset", category: "Non-current assets", cashFlowClass: "investing" },
  { code: "1400", name: "Intercompany loans receivable", type: "asset", category: "Non-current assets", isIntercompany: true, cashFlowClass: "investing" },
  { code: "1500", name: "Inventories", type: "asset", category: "Current assets", cashFlowClass: "operating" },
  { code: "1600", name: "Trade receivables", type: "asset", category: "Current assets", cashFlowClass: "operating" },
  { code: "1650", name: "Intercompany receivables", type: "asset", category: "Current assets", isIntercompany: true, cashFlowClass: "operating" },
  { code: "1700", name: "Prepayments and other receivables", type: "asset", category: "Current assets", cashFlowClass: "operating" },
  { code: "1800", name: "Cash and cash equivalents", type: "asset", category: "Current assets", cashFlowClass: "cash" },

  { code: "2000", name: "Long-term borrowings", type: "liability", category: "Non-current liabilities", cashFlowClass: "financing" },
  { code: "2100", name: "Lease liabilities", type: "liability", category: "Non-current liabilities", cashFlowClass: "financing" },
  { code: "2150", name: "Employees' end of service benefits", type: "liability", category: "Non-current liabilities", cashFlowClass: "operating" },
  {
    code: "2200",
    name: "Intercompany loans payable",
    type: "liability",
    category: "Non-current liabilities",
    isIntercompany: true,
    cashFlowClass: "financing",
  },
  { code: "2500", name: "Trade payables", type: "liability", category: "Current liabilities", cashFlowClass: "operating" },
  { code: "2550", name: "Intercompany payables", type: "liability", category: "Current liabilities", isIntercompany: true, cashFlowClass: "operating" },
  { code: "2600", name: "Accruals and other payables", type: "liability", category: "Current liabilities", cashFlowClass: "operating" },
  { code: "2700", name: "Zakat and income tax payable", type: "liability", category: "Current liabilities", cashFlowClass: "operating" },
  { code: "2800", name: "Short-term borrowings", type: "liability", category: "Current liabilities", cashFlowClass: "financing" },
  {
    code: "2990",
    name: "Intercompany differences (suspense)",
    type: "liability",
    category: "Current liabilities",
    systemTag: "ic_difference",
    cashFlowClass: "none",
  },

  { code: "3000", name: "Share capital", type: "equity", category: "Equity", systemTag: "share_capital", cashFlowClass: "financing" },
  { code: "3100", name: "Statutory reserve", type: "equity", category: "Equity", cashFlowClass: "financing" },
  { code: "3200", name: "Retained earnings", type: "equity", category: "Equity", systemTag: "retained_earnings", cashFlowClass: "none" },
  {
    code: "3300",
    name: "Foreign currency translation reserve",
    type: "equity",
    category: "Equity",
    systemTag: "translation_reserve",
    cashFlowClass: "none",
  },
  { code: "3900", name: "Non-controlling interests", type: "equity", category: "Equity", systemTag: "nci_equity", cashFlowClass: "financing" },

  { code: "4000", name: "Revenue", type: "revenue", category: "Revenue", cashFlowClass: "operating" },
  { code: "4100", name: "Intercompany revenue", type: "revenue", category: "Revenue", isIntercompany: true, cashFlowClass: "operating" },
  { code: "4500", name: "Other income", type: "revenue", category: "Other income", cashFlowClass: "operating" },
  { code: "4600", name: "Finance income", type: "revenue", category: "Finance income", cashFlowClass: "operating" },
  { code: "4700", name: "Dividend income", type: "revenue", category: "Other income", isIntercompany: true, cashFlowClass: "operating" },

  { code: "5000", name: "Cost of revenue", type: "expense", category: "Cost of revenue", cashFlowClass: "operating" },
  { code: "5100", name: "Intercompany cost of revenue", type: "expense", category: "Cost of revenue", isIntercompany: true, cashFlowClass: "operating" },
  { code: "6000", name: "Salaries and employee benefits", type: "expense", category: "Operating expenses", cashFlowClass: "operating" },
  { code: "6100", name: "Depreciation and amortisation", type: "expense", category: "Operating expenses", cashFlowClass: "operating" },
  { code: "6200", name: "General and administrative expenses", type: "expense", category: "Operating expenses", cashFlowClass: "operating" },
  { code: "6300", name: "Selling and distribution expenses", type: "expense", category: "Operating expenses", cashFlowClass: "operating" },
  { code: "6400", name: "Intercompany management fees", type: "expense", category: "Operating expenses", isIntercompany: true, cashFlowClass: "operating" },
  { code: "7000", name: "Finance costs", type: "expense", category: "Finance costs", cashFlowClass: "operating" },
  { code: "8000", name: "Zakat and income tax", type: "expense", category: "Zakat and tax", cashFlowClass: "operating" },
  {
    code: "8900",
    name: "Profit attributable to non-controlling interests",
    type: "expense",
    category: "Attribution",
    systemTag: "nci_profit",
    cashFlowClass: "operating",
  },
];
