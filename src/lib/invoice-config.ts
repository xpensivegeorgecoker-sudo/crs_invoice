/**
 * Per-type configuration (spec section 4).
 *
 * One place that describes, for each of the five invoice types:
 *   - its label and counter prefix
 *   - its approval chain, in order
 *   - its POET / journal line columns, in the order the spec lists them
 *   - which optional header blocks it shows
 *
 * Everything in the UI and the export is driven from here, so adding a
 * type or reordering a chain is a change to this file only.
 */

export type InvoiceType =
  | "payment_request"
  | "cash_advance"
  | "general_journal"
  | "liquidation"
  | "cash_receipt";

export type StageKey =
  | "requestor"
  | "checked"
  | "verified"
  | "pm"
  | "hoops"
  | "entered"
  | "country"
  | "finance";

export type PoetColumn = {
  key:
    | "project" | "task" | "contract" | "eorg" | "etype" | "bu" | "entity"
    | "supplier" | "description" | "amount" | "debit" | "credit" | "receipt_number";
  label: string;
  /** dropdown sourced from a POET master list */
  list?: "project" | "task" | "contract" | "eorg" | "etype" | "bu" | "entity";
  /** dropdown sourced from the Vendors master list */
  vendors?: boolean;
  kind: "select" | "number" | "text" | "readonly";
};

export type StageDef = {
  key: StageKey;
  label: string;
  /** which master list the signer picks their name from */
  source: "approvers" | "requestors";
};

export type TypeConfig = {
  type: InvoiceType;
  label: string;
  shortLabel: string;
  /** label shown on the originating block */
  originatorLabel: string;
  /** stages after the originator, in order, excluding Finance */
  stages: StageDef[];
  poet: PoetColumn[];
  /** which amount column feeds dashboard totals (spec section 11) */
  totalField: "amount" | "debit";
  /** header "Type" dropdown, if this type has one */
  headerType?: { label: string; options: string[] };
  /** Finance can stamp PAID / send Payment Advice (spec section 7) */
  paymentAdvice: boolean;
  /** show debit/credit totals and a balanced indicator */
  balanced?: boolean;
};

const APPROVER = "approvers" as const;
const REQUESTOR = "requestors" as const;

export const TYPES: Record<InvoiceType, TypeConfig> = {
  payment_request: {
    type: "payment_request",
    label: "Payment Request",
    shortLabel: "Payment Request",
    originatorLabel: "Requested By",
    stages: [
      { key: "checked", label: "Checked By", source: APPROVER },
      { key: "verified", label: "Verified By", source: APPROVER },
      { key: "pm", label: "PM / Budget Holder", source: APPROVER },
      { key: "hoops", label: "HoOPS / Ops Manager", source: APPROVER },
      { key: "country", label: "Country Representative", source: APPROVER },
    ],
    poet: [
      { key: "project", label: "Project", list: "project", kind: "select" },
      { key: "task", label: "Task", list: "task", kind: "select" },
      { key: "contract", label: "Contract", list: "contract", kind: "select" },
      { key: "eorg", label: "Expenditure Org.", list: "eorg", kind: "select" },
      { key: "etype", label: "Expenditure Type", list: "etype", kind: "select" },
      { key: "bu", label: "Business Unit", list: "bu", kind: "select" },
      { key: "amount", label: "Amount", kind: "number" },
    ],
    totalField: "amount",
    paymentAdvice: true,
  },

  cash_advance: {
    type: "cash_advance",
    label: "Cash Advance",
    shortLabel: "Cash Advance",
    originatorLabel: "Prepared By",
    stages: [
      { key: "verified", label: "Verified By", source: APPROVER },
      { key: "country", label: "Country Representative", source: APPROVER },
    ],
    poet: [
      { key: "debit", label: "Amount Debit", kind: "number" },
      { key: "credit", label: "Amount Credit", kind: "number" },
      { key: "entity", label: "Entity", list: "entity", kind: "select" },
      { key: "project", label: "Project", list: "project", kind: "select" },
      { key: "etype", label: "Expenditure Type", list: "etype", kind: "select" },
      { key: "task", label: "Task", list: "task", kind: "select" },
      { key: "contract", label: "Contract", list: "contract", kind: "select" },
    ],
    totalField: "debit",
    paymentAdvice: true,
  },

  general_journal: {
    type: "general_journal",
    label: "General Journal",
    shortLabel: "General Journal",
    originatorLabel: "Prepared By",
    stages: [
      { key: "verified", label: "Verified By", source: APPROVER },
      { key: "entered", label: "Entered By", source: REQUESTOR },
      { key: "country", label: "Country Representative", source: APPROVER },
    ],
    poet: [
      { key: "etype", label: "Expenditure Type", list: "etype", kind: "select" },
      { key: "debit", label: "Amount Debit", kind: "number" },
      { key: "credit", label: "Amount Credit", kind: "number" },
      { key: "entity", label: "Entity", list: "entity", kind: "select" },
      { key: "project", label: "Project", list: "project", kind: "select" },
      { key: "supplier", label: "Supplier", vendors: true, kind: "select" },
      { key: "task", label: "Task", list: "task", kind: "select" },
      { key: "eorg", label: "Expenditure Org.", list: "eorg", kind: "select" },
      { key: "contract", label: "Contract", list: "contract", kind: "select" },
      { key: "description", label: "Description", kind: "text" },
    ],
    totalField: "debit",
    headerType: {
      label: "Type",
      options: ["Cash Advance", "Prepayment", "Advance to vendor", "Internal Clearing", "Corrections"],
    },
    // Spec 4.3: General Journal is explicitly excluded from PAID / Payment Advice.
    paymentAdvice: false,
    balanced: true,
  },

  liquidation: {
    type: "liquidation",
    label: "Liquidation",
    shortLabel: "Liquidation",
    originatorLabel: "Prepared By",
    stages: [
      { key: "verified", label: "Verified By", source: APPROVER },
      { key: "country", label: "Country Representative", source: APPROVER },
    ],
    poet: [
      { key: "debit", label: "Amount Debit", kind: "number" },
      { key: "credit", label: "Amount Credit", kind: "number" },
      { key: "entity", label: "Entity", list: "entity", kind: "select" },
      { key: "project", label: "Project", list: "project", kind: "select" },
      { key: "etype", label: "Expenditure Type", list: "etype", kind: "select" },
      { key: "task", label: "Task", list: "task", kind: "select" },
      { key: "contract", label: "Contract", list: "contract", kind: "select" },
    ],
    totalField: "debit",
    headerType: { label: "Type", options: ["Liquidation", "Reimbursement"] },
    paymentAdvice: true,
  },

  cash_receipt: {
    type: "cash_receipt",
    label: "Cash Receipt Voucher",
    shortLabel: "Cash Receipt",
    originatorLabel: "Prepared By",
    stages: [
      { key: "verified", label: "Verified By", source: APPROVER },
      { key: "country", label: "Country Representative", source: APPROVER },
    ],
    poet: [
      { key: "receipt_number", label: "Receipt Number", kind: "readonly" },
      { key: "debit", label: "Amount Debit", kind: "number" },
      { key: "credit", label: "Amount Credit", kind: "number" },
      { key: "entity", label: "Entity", list: "entity", kind: "select" },
      { key: "project", label: "Project", list: "project", kind: "select" },
      { key: "etype", label: "Expenditure Type", list: "etype", kind: "select" },
      { key: "task", label: "Task", list: "task", kind: "select" },
      { key: "eorg", label: "Expenditure Org.", list: "eorg", kind: "select" },
      { key: "contract", label: "Contract", list: "contract", kind: "select" },
      { key: "description", label: "Description", kind: "text" },
    ],
    totalField: "debit",
    headerType: { label: "Type", options: ["Employee", "Vendor", "Donor", "Beneficiary"] },
    paymentAdvice: true,
  },
};

export const TYPE_LIST = Object.values(TYPES);

export const PRIORITIES = ["Routine", "High", "Urgent"] as const;
export const PAYMENT_TYPES = ["Wire Transfer", "Check", "Mobile Money", "Orange Money"] as const;
export const PAYMENT_KINDS = ["Single Payment", "Bulk Payment"] as const;

export const ROLE_LABELS: Record<StageKey, string> = {
  requestor: "Requestor / Prepared By",
  checked: "Finance Checker",
  verified: "Finance Verifier",
  pm: "PM / Budget Holder",
  hoops: "HoOPS / Ops Manager",
  entered: "Entered By",
  country: "Country Representative",
  finance: "Finance Staff",
};

/**
 * Spec section 13: PM/Budget Holder and Country Rep can see the invoice list
 * from Manage Lists but may not open records from it.
 */
export const CAN_OPEN_FROM_LISTS: StageKey[] = [
  "requestor", "checked", "verified", "hoops", "finance",
];

/** Full ordered chain including the originator and Finance. */
export function fullChain(type: InvoiceType): StageDef[] {
  const cfg = TYPES[type];
  return [
    { key: "requestor", label: cfg.originatorLabel, source: REQUESTOR },
    ...cfg.stages,
  ];
}

/** Which stage key is currently awaiting action, or null once routed. */
export function stageAt(type: InvoiceType, index: number): StageDef | null {
  return TYPES[type].stages[index] ?? null;
}
