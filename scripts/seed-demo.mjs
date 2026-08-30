/**
 * Seeds demonstration invoices at different points in their lifecycle so the
 * dashboard and register have real figures. Safe to re-run: it removes any
 * invoice it previously created (matched by the marker in the justification).
 *
 *   node scripts/seed-demo.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false } }
);

const MARKER = "[demo]";
const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const daysAgo = (n) => iso(new Date(today.getTime() - n * 864e5));

// Fiscal period (Oct-Sep): Oct = 01, and Oct-Dec roll into the next FY label.
const fm = ((today.getMonth() + 3) % 12) + 1;
const fy = today.getMonth() >= 9 ? today.getFullYear() + 1 : today.getFullYear();
const mmyy = `${String(fm).padStart(2, "0")}${String(fy % 100).padStart(2, "0")}`;

const { data: profile } = await db.from("profiles").select("id, full_name").limit(1).single();
if (!profile) throw new Error("No profile found - sign up in the app first.");

const [{ data: requestors }, { data: employees }, { data: vendors }, { data: banks }, { data: poet }] =
  await Promise.all([
    db.from("requestors").select("*"),
    db.from("employees").select("*"),
    db.from("vendors").select("*"),
    db.from("bank_accounts").select("*"),
    db.from("poet_values").select("*"),
  ]);

const pick = (key, i = 0) => poet.filter((p) => p.list_key === key)[i]?.value ?? null;

// remove previous demo rows
const { data: old } = await db.from("invoices").select("id").like("payment_justification", `${MARKER}%`);
if (old?.length) {
  await db.from("invoices").delete().in("id", old.map((o) => o.id));
  console.log(`removed ${old.length} previous demo invoice(s)`);
}

const STAGES = {
  payment_request: ["checked", "verified", "pm", "hoops", "country"],
  cash_advance: ["verified", "country"],
  general_journal: ["verified", "entered", "country"],
  liquidation: ["verified", "country"],
  cash_receipt: ["verified", "country"],
};

const SIGNERS = {
  checked: "Fatu Konneh",
  verified: "Sekou Bility",
  pm: "Dr. Alfred Cooper",
  hoops: "Nathaniel Barclay",
  country: "Sister Mary Doe",
  entered: "Musu Kollie",
};

async function makeInvoice({ type, header, lines, signedUpTo, state, financeStatus, log }) {
  const prefix =
    type === "general_journal" ? "LR-INV_GJ"
      : type === "cash_receipt" ? null : "LR-INV_TF";

  let finance_ref = null, seq = null;
  if (prefix) {
    const { data } = await db.rpc("next_reference", { p_prefix: prefix, p_period: mmyy });
    seq = data;
    finance_ref = `${prefix}-${mmyy}-${String(data).padStart(3, "0")}`;
  } else {
    finance_ref = `LR-INV_CR-${header.receipt_number}`;
  }

  const stages = STAGES[type];
  const { data: inv, error } = await db
    .from("invoices")
    .insert({
      type,
      finance_ref,
      fiscal_year: fy,
      fiscal_month: fm,
      seq,
      date_of_request: header.date_of_request ?? daysAgo(6),
      accounting_period: `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`,
      voucher_date: header.voucher_date ?? daysAgo(6),
      created_by: profile.id,
      state,
      current_stage: state === "routed" ? stages.length : signedUpTo,
      routed_at: state === "routed" ? new Date().toISOString() : null,
      finance_status: financeStatus ?? null,
      finance_status_date: financeStatus ? daysAgo(1) : null,
      ...header,
    })
    .select("id, finance_ref")
    .single();

  if (error) throw error;

  await db.from("invoice_stages").insert(
    stages.map((s, i) => ({
      invoice_id: inv.id,
      stage: s,
      stage_order: i,
      state: i < signedUpTo || state === "routed" ? "signed" : "awaiting",
      signer_name: i < signedUpTo || state === "routed" ? SIGNERS[s] : null,
      signed_at: i < signedUpTo || state === "routed" ? daysAgo(5 - i) : null,
    }))
  );

  await db.from("invoice_lines").insert(
    lines.map((l, i) => ({ invoice_id: inv.id, line_no: i + 1, ...l }))
  );

  await db.from("invoice_log").insert(
    log.map((entry, i) => ({
      invoice_id: inv.id,
      actor: entry.actor,
      action: entry.action,
      detail: entry.detail ?? null,
      at: new Date(today.getTime() - (log.length - i) * 864e5).toISOString(),
    }))
  );

  console.log(`  ${inv.finance_ref.padEnd(22)} ${type.padEnd(17)} ${state}${financeStatus ? ` / ${financeStatus}` : ""}`);
  return inv;
}

console.log("seeding demo invoices...");

// 1. Payment Request, fully approved and PAID
await makeInvoice({
  type: "payment_request",
  state: "routed",
  financeStatus: "paid",
  signedUpTo: 5,
  header: {
    payment_justification: `${MARKER} Fuel and vehicle maintenance for the Bong County field office, August distribution round.`,
    priority: "Routine",
    budget_number: "BUD-2026-0142",
    requestor_id: requestors[0].id,
    reference_ops: `LR-FY${String(fy % 100)}-RFP-${requestors[0].ext_id.padStart(5, "0")}`,
    vendor_id: vendors.find((v) => v.name.includes("Fuel"))?.id ?? vendors[2].id,
    type_of_payment: "Wire Transfer",
    kind_of_payment: "Single Payment",
    vendor_invoice_number: "LFD-8871",
    wire_title: "Liberia Fuel Distributors",
    wire_account: "0455-9982-1120",
    wire_bank: "Ecobank Liberia",
    wire_address: "Ashmun Street, Monrovia",
    payment_advice_note: "Payment released against invoice LFD-8871.",
    payment_advice_sent_at: new Date(today.getTime() - 864e5).toISOString(),
  },
  lines: [
    { project: pick("project", 0), task: pick("task", 3), contract: pick("contract", 0), eorg: pick("eorg", 1), etype: pick("etype", 1), bu: pick("bu", 0), amount: 8450.00 },
    { project: pick("project", 0), task: pick("task", 0), contract: pick("contract", 0), eorg: pick("eorg", 1), etype: pick("etype", 0), bu: pick("bu", 0), amount: 1275.50 },
  ],
  log: [
    { actor: profile.full_name, action: "Created", detail: "Payment Request" },
    { actor: profile.full_name, action: "Submitted", detail: "Signed by Musu Kollie" },
    { actor: "Fatu Konneh", action: "Checked By signed" },
    { actor: "Sekou Bility", action: "Verified By signed" },
    { actor: "Dr. Alfred Cooper", action: "PM / Budget Holder signed" },
    { actor: "Nathaniel Barclay", action: "HoOPS / Ops Manager signed" },
    { actor: "Sister Mary Doe", action: "Country Representative signed", detail: "routed to Finance" },
    { actor: profile.full_name, action: "Finance status set", detail: "Paid" },
    { actor: profile.full_name, action: "Payment advice sent", detail: "3 recipient(s)" },
  ],
});

// 2. Payment Request, mid-chain at the Budget Holder
await makeInvoice({
  type: "payment_request",
  state: "in_review",
  signedUpTo: 2,
  header: {
    payment_justification: `${MARKER} Printing of WASH training manuals and facilitator guides for the September rollout.`,
    priority: "High",
    budget_number: "BUD-2026-0155",
    requestor_id: requestors[2].id,
    reference_ops: `LR-FY${String(fy % 100)}-RFP-${requestors[2].ext_id.padStart(5, "0")}`,
    vendor_id: vendors.find((v) => v.name.includes("Print"))?.id ?? vendors[5].id,
    type_of_payment: "Check",
    kind_of_payment: "Single Payment",
    vendor_invoice_number: "DPM-2214",
  },
  lines: [
    { project: pick("project", 2), task: pick("task", 2), contract: pick("contract", 1), eorg: pick("eorg", 0), etype: pick("etype", 2), bu: pick("bu", 0), amount: 3960.00 },
  ],
  log: [
    { actor: profile.full_name, action: "Created", detail: "Payment Request" },
    { actor: profile.full_name, action: "Submitted", detail: "Signed by Bendu Sherman" },
    { actor: "Fatu Konneh", action: "Checked By signed" },
    { actor: "Sekou Bility", action: "Verified By signed" },
  ],
});

// 3. Cash Advance, routed and pending payment
await makeInvoice({
  type: "cash_advance",
  state: "routed",
  financeStatus: "pending_payment",
  signedUpTo: 2,
  header: {
    payment_justification: `${MARKER} Travel advance for the Nimba county monitoring visit, 12 days including per diem.`,
    priority: "Routine",
    employee_id: employees[3].id,
    bank_account_id: banks[0].id,
    insight_reference: "INS-2026-0881",
  },
  lines: [
    { entity: pick("entity", 0), project: pick("project", 1), etype: pick("etype", 4), task: pick("task", 1), contract: pick("contract", 0), amount_debit: 2100.00, amount_credit: 0 },
    { entity: pick("entity", 0), project: pick("project", 1), etype: pick("etype", 3), task: pick("task", 1), contract: pick("contract", 0), amount_debit: 640.00, amount_credit: 0 },
  ],
  log: [
    { actor: profile.full_name, action: "Created", detail: "Cash Advance" },
    { actor: profile.full_name, action: "Submitted", detail: "Signed by Joseph Nyumah" },
    { actor: "Sekou Bility", action: "Verified By signed" },
    { actor: "Sister Mary Doe", action: "Country Representative signed", detail: "routed to Finance" },
  ],
});

// 4. Returned for correction - shows the red banner and the return path
await makeInvoice({
  type: "payment_request",
  state: "returned",
  signedUpTo: 1,
  header: {
    payment_justification: `${MARKER} Catering for the quarterly partners review meeting, Monrovia.`,
    priority: "Routine",
    budget_number: "BUD-2026-0161",
    requestor_id: requestors[4].id,
    reference_ops: `LR-FY${String(fy % 100)}-RFP-${requestors[4].ext_id.padStart(5, "0")}`,
    vendor_id: vendors.find((v) => v.name.includes("Catering"))?.id ?? vendors[4].id,
    type_of_payment: "Mobile Money",
    kind_of_payment: "Single Payment",
    was_returned: true,
    last_return_reason: "Supporting quotation is missing - attach the three competing quotes before resubmitting.",
    last_returned_by: "Sekou Bility",
    last_returned_stage: "verified",
  },
  lines: [
    { project: pick("project", 1), task: pick("task", 2), contract: pick("contract", 1), eorg: pick("eorg", 0), etype: pick("etype", 2), bu: pick("bu", 0), amount: 1850.00 },
  ],
  log: [
    { actor: profile.full_name, action: "Created", detail: "Payment Request" },
    { actor: profile.full_name, action: "Submitted", detail: "Signed by Korto Weah" },
    { actor: "Fatu Konneh", action: "Checked By signed" },
    { actor: "Sekou Bility", action: "Returned by Verified By", detail: "Supporting quotation is missing" },
  ],
});

// 5. General Journal, balanced, approved
await makeInvoice({
  type: "general_journal",
  state: "routed",
  financeStatus: "approved",
  signedUpTo: 3,
  header: {
    payment_justification: `${MARKER} Reclassification of prepaid insurance to the correct expenditure type for the period.`,
    gj_type: "Corrections",
  },
  lines: [
    { etype: pick("etype", 3), entity: pick("entity", 0), project: pick("project", 0), task: pick("task", 0), eorg: pick("eorg", 0), contract: pick("contract", 0), description: "Reclass from prepaid insurance", amount_debit: 4200.00, amount_credit: 0 },
    { etype: pick("etype", 0), entity: pick("entity", 0), project: pick("project", 0), task: pick("task", 0), eorg: pick("eorg", 0), contract: pick("contract", 0), description: "Offset to original account", amount_debit: 0, amount_credit: 4200.00 },
  ],
  log: [
    { actor: profile.full_name, action: "Created", detail: "General Journal" },
    { actor: profile.full_name, action: "Submitted", detail: "Signed by Musu Kollie" },
    { actor: "Sekou Bility", action: "Verified By signed" },
    { actor: "Musu Kollie", action: "Entered By signed" },
    { actor: "Sister Mary Doe", action: "Country Representative signed", detail: "routed to Finance" },
  ],
});

console.log("done.");
