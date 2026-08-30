/**
 * Fiscal calendar + reference numbering (spec sections 2 and 3).
 *
 * CRS fiscal year runs October-September:
 *   October = fiscal month 01 ... September = fiscal month 12
 *   Oct/Nov/Dec belong to the NEXT calendar year's fiscal year label.
 *
 * Example: a Payment Request created in October 2026 ->
 *   fiscal month 01, fiscal year label 27  ->  LR-INV_TF-0127-001
 */

export type FiscalPeriod = {
  /** 1 = October ... 12 = September */
  fiscalMonth: number;
  /** Four-digit fiscal year, e.g. 2027 */
  fiscalYear: number;
  /** Two-digit fiscal year label, e.g. "27" */
  yy: string;
  /** MMYY as used in reference numbers, e.g. "0127" */
  mmyy: string;
};

export function fiscalPeriod(date: Date = new Date()): FiscalPeriod {
  const m = date.getMonth(); // 0 = January
  const y = date.getFullYear();

  // Oct(9) -> 1, Nov(10) -> 2, Dec(11) -> 3, Jan(0) -> 4 ... Sep(8) -> 12
  const fiscalMonth = ((m + 3) % 12) + 1;
  const fiscalYear = m >= 9 ? y + 1 : y;
  const yy = String(fiscalYear % 100).padStart(2, "0");
  const mmyy = `${String(fiscalMonth).padStart(2, "0")}${yy}`;

  return { fiscalMonth, fiscalYear, yy, mmyy };
}

/** Counter prefix. PR / Cash Advance / Liquidation share one counter. */
export const TF_PREFIX = "LR-INV_TF";
export const GJ_PREFIX = "LR-INV_GJ";
export const CR_PREFIX = "LR-INV_CR";

export function counterPrefixFor(type: string): string | null {
  switch (type) {
    case "payment_request":
    case "cash_advance":
    case "liquidation":
      return TF_PREFIX;
    case "general_journal":
      return GJ_PREFIX;
    case "cash_receipt":
      return null; // manually numbered from the Receipt Number (spec 4.5)
    default:
      return null;
  }
}

export function formatFinanceRef(prefix: string, mmyy: string, seq: number): string {
  return `${prefix}-${mmyy}-${String(seq).padStart(3, "0")}`;
}

/** Cash Receipt Voucher reference: LR-INV_CR-{receipt number} (spec 4.5). */
export function cashReceiptRef(receiptNumber: string): string {
  return `${CR_PREFIX}-${(receiptNumber || "").trim()}`;
}

/**
 * Reference_Ops for Payment Request (spec 4.1):
 *   LR-FY##-RFP-#####   where ##### is the requestor's ID zero-padded to 5.
 */
export function referenceOps(yy: string, requestorExtId: string): string {
  const digits = (requestorExtId || "").replace(/\D/g, "");
  return `LR-FY${yy}-RFP-${digits.padStart(5, "0")}`;
}

/** Default accounting period (YYYY-MM) for a new invoice. */
export function defaultAccountingPeriod(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function isoDate(date: Date = new Date()): string {
  return date.toISOString().slice(0, 10);
}
