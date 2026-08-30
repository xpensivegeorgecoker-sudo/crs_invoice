import type { InvoiceType } from "./invoice-config";

export type Line = {
  line_no: number;
  project?: string | null;
  task?: string | null;
  contract?: string | null;
  eorg?: string | null;
  etype?: string | null;
  bu?: string | null;
  entity?: string | null;
  supplier_vendor_id?: number | null;
  description?: string | null;
  amount?: number | string | null;
  amount_debit?: number | string | null;
  amount_credit?: number | string | null;
  receipt_number?: string | null;
};

const n = (v: unknown): number => {
  const x = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(x) ? x : 0;
};

export const sumAmount = (lines: Line[]) => lines.reduce((t, l) => t + n(l.amount), 0);
export const sumDebit = (lines: Line[]) => lines.reduce((t, l) => t + n(l.amount_debit), 0);
export const sumCredit = (lines: Line[]) => lines.reduce((t, l) => t + n(l.amount_credit), 0);

/** Dashboard/export amount for an invoice (spec section 11). */
export function invoiceTotal(type: InvoiceType, lines: Line[]): number {
  return type === "payment_request" ? sumAmount(lines) : sumDebit(lines);
}

/**
 * "Received the amount of" (spec 4.2 and 4.4).
 *
 * General rule: total debit - total credit.
 * Liquidation-only exception: when liq_type is "Liquidation" and total debit
 * exceeds the Cash Advance Taken, Received = debit - cashAdvanceTaken.
 *
 * NOTE: the spec flags this formula as an ambiguous reading of the original
 * request - confirm with the business owner before relying on it in production.
 */
export function receivedAmount(opts: {
  type: InvoiceType;
  lines: Line[];
  liqType?: string | null;
  cashAdvanceTaken?: number | string | null;
}): number {
  const debit = sumDebit(opts.lines);
  const credit = sumCredit(opts.lines);
  const taken = n(opts.cashAdvanceTaken);

  if (opts.type === "liquidation" && opts.liqType === "Liquidation" && debit > taken) {
    return debit - taken;
  }
  return debit - credit;
}

export function isBalanced(lines: Line[]): boolean {
  return Math.abs(sumDebit(lines) - sumCredit(lines)) < 0.005;
}

/** Leading code token of a "CODE Description" master-list value (spec section 5). */
export function codeOf(value?: string | null): string {
  if (!value) return "";
  return value.trim().split(/\s+/)[0] ?? "";
}

/**
 * Concatenated POET code for the export (spec section 10):
 *   Entity.Project.ExpenditureType.ExpenditureOrg.Contract.000.000
 *
 * NOTE: the original request listed "Entity" twice but the worked example has
 * seven segments; this uses each field once. Confirm before production use.
 */
export function poetCode(line: Line): string {
  return [
    codeOf(line.entity),
    codeOf(line.project),
    codeOf(line.etype),
    codeOf(line.eorg),
    codeOf(line.contract),
    "000",
    "000",
  ].join(".");
}

export const money = (v: number) =>
  v.toLocaleString("en-US", { style: "currency", currency: "USD" });
