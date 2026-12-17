import type { DecimalMoneyString, TransactionStatus, TransactionType } from "@arthiq/shared-types";
import type { ForecastPoint } from "@/components/charts/CashFlowForecastChart";
import type { CategorySlice } from "@/components/charts/CategoryDistributionBars";
import type { BudgetRow } from "@/components/charts/BudgetConsumptionList";

/**
 * EXPLICIT SAMPLE PREVIEW DATA (Phase 02 High-Fidelity Design Prototype).
 * Clearly labeled in every UI surface; not live production ledger data.
 */

export interface SampleTransaction {
  id: string;
  date: string;
  merchant: string;
  narration: string;
  account: string;
  category: string;
  type: TransactionType;
  status: TransactionStatus;
  amount: DecimalMoneyString;
  provenance: "CSV Import (HDFC)" | "Receipt OCR" | "Manual Entry";
  linkedRefundNote?: string;
}

export const SAMPLE_KPI_SUMMARY = {
  cycleLabel: "18 Nov – 17 Dec 2026",
  liquidBalance: "148320.0000",
  cycleInflow: "95000.0000",
  cycleOutflow: "66550.0000",
  internalTransfersExcluded: "18000.0000",
  netSurplus: "28450.0000",
  savingsRatePercent: "29.9",
} as const;

export const SAMPLE_FORECAST_POINTS: readonly ForecastPoint[] = [
  { dateLabel: "20 Nov", isForecast: false, actualOrMedian: 162400 },
  { dateLabel: "27 Nov", isForecast: false, actualOrMedian: 149100 },
  { dateLabel: "04 Dec", isForecast: false, actualOrMedian: 136800 },
  { dateLabel: "11 Dec", isForecast: false, actualOrMedian: 156200 },
  { dateLabel: "17 Dec", isForecast: false, actualOrMedian: 148320 },
  { dateLabel: "24 Dec", isForecast: true, actualOrMedian: 139500, p10: 131000, p90: 146800 },
  { dateLabel: "31 Dec", isForecast: true, actualOrMedian: 129800, p10: 118500, p90: 140200 },
  { dateLabel: "05 Jan", isForecast: true, actualOrMedian: 184200, p10: 171000, p90: 196500 },
  { dateLabel: "15 Jan", isForecast: true, actualOrMedian: 164900, p10: 148200, p90: 181400 },
];

export const SAMPLE_CATEGORIES: readonly CategorySlice[] = [
  { name: "Rent & Utilities", amount: "24850.0000", percent: 37, colorIndex: 1 },
  { name: "Groceries & Mess", amount: "12400.0000", percent: 19, colorIndex: 2 },
  { name: "Education Loan EMI", amount: "8000.0000", percent: 12, colorIndex: 3 },
  { name: "Dining & Delivery", amount: "7900.0000", percent: 12, colorIndex: 4 },
  { name: "Transit & Metro", amount: "5400.0000", percent: 8, colorIndex: 5 },
  { name: "Healthcare & Other", amount: "8000.0000", percent: 12, colorIndex: 6 },
];

export const SAMPLE_BUDGETS: readonly BudgetRow[] = [
  { category: "Groceries & Household", spent: "12400.0000", limit: "14000.0000", percentUsed: 89 },
  { category: "Dining & Food Delivery", spent: "7900.0000", limit: "7000.0000", percentUsed: 113 },
  { category: "Transit & Fuel", spent: "5400.0000", limit: "8000.0000", percentUsed: 68 },
  { category: "Subscriptions & Cloud", spent: "1899.0000", limit: "2500.0000", percentUsed: 76 },
];

export const SAMPLE_GOALS = [
  {
    id: "goal-ef",
    name: "Emergency Fund (6 Months)",
    saved: "215000.0000",
    target: "300000.0000",
    targetDate: "Aug 2027",
    monthlyPace: "12000.0000",
    status: "On schedule",
  },
  {
    id: "goal-laptop",
    name: "Workstation Upgrade",
    saved: "32000.0000",
    target: "65000.0000",
    targetDate: "Apr 2027",
    monthlyPace: "8000.0000",
    status: "On schedule",
  },
] as const;

export const SAMPLE_TRANSACTIONS: readonly SampleTransaction[] = [
  {
    id: "txn_01j9f82k",
    date: "17 Dec 2026",
    merchant: "BigBasket Daily",
    narration: "UPI/435219801/bigbasket@okicici",
    account: "ICICI Spend ••4812",
    category: "Groceries & Household",
    type: "expense",
    status: "posted",
    amount: "1420.0000",
    provenance: "CSV Import (HDFC)",
  },
  {
    id: "txn_01j9f71m",
    date: "16 Dec 2026",
    merchant: "HDFC → ICICI Self Transfer",
    narration: "IMPS/SELF-SWEEP-DEC",
    account: "HDFC Salary ••9021",
    category: "Internal Transfer",
    type: "transfer",
    status: "reconciled",
    amount: "18000.0000",
    provenance: "CSV Import (HDFC)",
  },
  {
    id: "txn_01j9f59x",
    date: "15 Dec 2026",
    merchant: "Swiggy Refund",
    narration: "UPI-REV/Swiggy Order #9182",
    account: "ICICI Spend ••4812",
    category: "Dining & Delivery",
    type: "refund",
    status: "reconciled",
    amount: "485.0000",
    provenance: "Receipt OCR",
    linkedRefundNote: "Linked to original debit txn_01j9e88a (₹485.00)",
  },
  {
    id: "txn_01j9f42b",
    date: "14 Dec 2026",
    merchant: "Namma Metro",
    narration: "UPI/BMRCL-CARD-RELOAD",
    account: "ICICI Spend ••4812",
    category: "Transit & Fuel",
    type: "expense",
    status: "posted",
    amount: "600.0000",
    provenance: "Manual Entry",
  },
  {
    id: "txn_01j9e20p",
    date: "01 Dec 2026",
    merchant: "Acme Systems India Pvt Ltd",
    narration: "NEFT/SALARY-DEC2026",
    account: "HDFC Salary ••9021",
    category: "Salary Income",
    type: "income",
    status: "reconciled",
    amount: "95000.0000",
    provenance: "CSV Import (HDFC)",
  },
];
