"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "./supabase/server";
import { requireUser, hasRole, type CurrentUser } from "./auth";
import { sendMail, invoiceLink } from "./mail";
import {
  TYPES, type InvoiceType, type StageKey,
} from "./invoice-config";
import {
  fiscalPeriod, counterPrefixFor, formatFinanceRef, cashReceiptRef,
  referenceOps, defaultAccountingPeriod, isoDate,
} from "./fiscal";
import { invoiceTotal, money, type Line } from "./totals";
import { DOCS_BUCKET, SIG_BUCKET } from "./storage";

type Result = { ok: true; id?: string } | { ok: false; error: string };

async function log(invoiceId: string, user: CurrentUser, action: string, detail?: string) {
  const db = createAdminClient();
  await db.from("invoice_log").insert({
    invoice_id: invoiceId,
    actor: user.fullName,
    actor_user_id: user.id,
    action,
    detail: detail ?? null,
  });
}

async function appUrl(): Promise<string> {
  const db = createAdminClient();
  const { data } = await db.from("app_settings").select("app_url").eq("id", 1).single();
  return data?.app_url ?? "";
}

// --------------------------------------------------------------- create

export async function createInvoice(type: InvoiceType): Promise<Result> {
  const user = await requireUser();
  if (!hasRole(user, "requestor")) {
    return { ok: false, error: "Your account is not set up to raise invoices." };
  }

  const db = createAdminClient();
  const fp = fiscalPeriod();
  const prefix = counterPrefixFor(type);

  let financeRef: string | null = null;
  let seq: number | null = null;

  if (prefix) {
    const { data, error } = await db.rpc("next_reference", { p_prefix: prefix, p_period: fp.mmyy });
    if (error) return { ok: false, error: error.message };
    seq = data as number;
    financeRef = formatFinanceRef(prefix, fp.mmyy, seq);
  }

  const { data: inv, error } = await db
    .from("invoices")
    .insert({
      type,
      finance_ref: financeRef,
      fiscal_year: fp.fiscalYear,
      fiscal_month: fp.fiscalMonth,
      seq,
      date_of_request: isoDate(),
      accounting_period: defaultAccountingPeriod(),
      voucher_date: isoDate(),
      created_by: user.id,
      state: "draft",
      current_stage: 0,
    })
    .select("id")
    .single();

  if (error || !inv) return { ok: false, error: error?.message ?? "Could not create the invoice." };

  // one row per approval stage, in order (spec section 6)
  const stages = TYPES[type].stages.map((s, i) => ({
    invoice_id: inv.id,
    stage: s.key,
    stage_order: i,
    state: "awaiting" as const,
  }));
  await db.from("invoice_stages").insert(stages);
  await db.from("invoice_lines").insert({ invoice_id: inv.id, line_no: 1 });

  await log(inv.id, user, "Created", `${TYPES[type].label}${financeRef ? ` (${financeRef})` : ""}`);
  revalidatePath("/invoices");
  return { ok: true, id: inv.id };
}

// ----------------------------------------------------------------- save

export async function saveInvoice(
  id: string,
  header: Record<string, unknown>,
  lines: Line[],
  expectedVersion: number
): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const { data: inv } = await db
    .from("invoices")
    .select("id, type, state, current_stage, created_by, version, receipt_number")
    .eq("id", id)
    .single();
  if (!inv) return { ok: false, error: "Invoice not found." };

  // Optimistic locking (spec section 17)
  if (inv.version !== expectedVersion) {
    return { ok: false, error: "Someone else changed this invoice while you were editing. Reload and try again." };
  }

  const editableByOwner = inv.state === "draft" || inv.state === "returned";
  const isOwner = inv.created_by === user.id;

  // Spec 4.1: the Checker may edit the POET table while it is their turn.
  const checkerTurn =
    inv.type === "payment_request" &&
    inv.state === "in_review" &&
    TYPES[inv.type as InvoiceType].stages[inv.current_stage]?.key === "checked" &&
    hasRole(user, "checked");

  if (!((editableByOwner && (isOwner || user.isAdmin)) || checkerTurn)) {
    return { ok: false, error: "This invoice is locked at its current stage." };
  }

  const patch: Record<string, unknown> = checkerTurn ? {} : { ...header };

  // Cash Receipt Voucher reference tracks the typed receipt number (spec 4.5)
  if (!checkerTurn && inv.type === "cash_receipt") {
    const rn = String(header.receipt_number ?? inv.receipt_number ?? "");
    patch.finance_ref = rn ? cashReceiptRef(rn) : null;
  }

  // Reference_Ops recalculates with the requestor until submission (spec 4.1)
  if (!checkerTurn && inv.type === "payment_request" && header.requestor_id) {
    const { data: r } = await db
      .from("requestors").select("ext_id").eq("id", header.requestor_id).single();
    if (r) patch.reference_ops = referenceOps(fiscalPeriod().yy, r.ext_id);
  }

  if (Object.keys(patch).length > 0) {
    const { error } = await db.from("invoices").update(patch).eq("id", id).eq("version", expectedVersion);
    if (error) return { ok: false, error: error.message };
  }

  await db.from("invoice_lines").delete().eq("invoice_id", id);
  if (lines.length > 0) {
    const rows = lines.map((l, i) => ({
      invoice_id: id,
      line_no: i + 1,
      project: l.project ?? null,
      task: l.task ?? null,
      contract: l.contract ?? null,
      eorg: l.eorg ?? null,
      etype: l.etype ?? null,
      bu: l.bu ?? null,
      entity: l.entity ?? null,
      supplier_vendor_id: l.supplier_vendor_id ?? null,
      description: l.description ?? null,
      amount: l.amount === "" || l.amount == null ? null : Number(l.amount),
      amount_debit: l.amount_debit === "" || l.amount_debit == null ? null : Number(l.amount_debit),
      amount_credit: l.amount_credit === "" || l.amount_credit == null ? null : Number(l.amount_credit),
      receipt_number: l.receipt_number ?? null,
    }));
    const { error } = await db.from("invoice_lines").insert(rows);
    if (error) return { ok: false, error: error.message };
  }

  if (checkerTurn) await log(id, user, "POET coding corrected", "Edited at the Checked By stage");
  revalidatePath(`/invoices/${id}`);
  return { ok: true };
}

// ------------------------------------------------------------- workflow

async function notifyNextStage(invoiceId: string, type: InvoiceType, nextIndex: number, ref: string) {
  const db = createAdminClient();
  const next = TYPES[type].stages[nextIndex];
  if (!next) return;

  const source = next.source === "requestors" ? "requestors" : "approvers";
  const q = db.from(source).select("email").eq("active", true);
  const { data } = source === "approvers" ? await q.eq("stage", next.key) : await q;

  const url = invoiceLink(await appUrl(), invoiceId);
  await sendMail({
    invoiceId,
    to: (data ?? []).map((r: { email: string | null }) => r.email ?? ""),
    subject: `Action required: ${ref} awaiting ${next.label}`,
    body:
      `${ref} (${TYPES[type].label}) is now awaiting your approval as ${next.label}.\n\n` +
      `Open it here: ${url}\n\n` +
      `Please add your signature and either submit it to the next level or return it with a comment.`,
    kind: "stage_notify",
  });
}

/** Requestor / Prepared By submits the invoice into the chain. */
export async function submitInvoice(id: string, signerName: string): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const { data: inv } = await db
    .from("invoices").select("id, type, state, created_by, finance_ref, current_stage").eq("id", id).single();
  if (!inv) return { ok: false, error: "Invoice not found." };
  if (inv.created_by !== user.id && !user.isAdmin) {
    return { ok: false, error: "Only the person who raised this invoice can submit it." };
  }
  if (inv.state !== "draft" && inv.state !== "returned") {
    return { ok: false, error: "This invoice has already been submitted." };
  }

  const { data: lines } = await db.from("invoice_lines").select("*").eq("invoice_id", id);
  if (!lines || lines.length === 0) return { ok: false, error: "Add at least one POET coding line first." };

  const resuming = inv.state === "returned";
  await db.from("invoices").update({
    state: "in_review",
    was_returned: resuming,
  }).eq("id", id);

  await log(id, user, resuming ? "Resubmitted" : "Submitted", `Signed by ${signerName}`);
  await notifyNextStage(id, inv.type as InvoiceType, inv.current_stage, inv.finance_ref ?? "This invoice");

  revalidatePath(`/invoices/${id}`);
  return { ok: true };
}

/** An approval stage signs and passes the invoice on. */
export async function signStage(id: string, signerName: string): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const { data: inv } = await db
    .from("invoices").select("id, type, state, current_stage, finance_ref").eq("id", id).single();
  if (!inv) return { ok: false, error: "Invoice not found." };
  if (inv.state !== "in_review") return { ok: false, error: "This invoice is not awaiting approval." };

  const cfg = TYPES[inv.type as InvoiceType];
  const stage = cfg.stages[inv.current_stage];
  if (!stage) return { ok: false, error: "This invoice has already completed its approval chain." };
  if (!hasRole(user, stage.key)) {
    return { ok: false, error: `Only ${stage.label} can sign at this stage.` };
  }
  if (!signerName) return { ok: false, error: "Select your name before submitting." };

  await db.from("invoice_stages").update({
    state: "signed",
    signer_name: signerName,
    signer_user_id: user.id,
    signed_at: isoDate(),
  }).eq("invoice_id", id).eq("stage", stage.key);

  const nextIndex = inv.current_stage + 1;
  const isLast = nextIndex >= cfg.stages.length;
  const ref = inv.finance_ref ?? "This invoice";

  if (isLast) {
    await db.from("invoices").update({
      current_stage: nextIndex,
      state: "routed",
      routed_at: new Date().toISOString(),
    }).eq("id", id);
    await log(id, user, `${stage.label} signed`, `${signerName} - routed to Finance`);

    const { data: recips } = await db.from("routing_recipients").select("email");
    const url = invoiceLink(await appUrl(), id);
    await sendMail({
      invoiceId: id,
      to: (recips ?? []).map((r) => r.email),
      subject: `Fully approved: ${ref} routed to Finance`,
      body: `${ref} (${cfg.label}) has completed its approval chain and is now with Finance.\n\nOpen it here: ${url}`,
      kind: "routed",
    });
  } else {
    await db.from("invoices").update({ current_stage: nextIndex }).eq("id", id);
    await log(id, user, `${stage.label} signed`, signerName);
    await notifyNextStage(id, inv.type as InvoiceType, nextIndex, ref);
  }

  revalidatePath(`/invoices/${id}`);
  return { ok: true };
}

/** Return the invoice to the Requestor with a required comment (spec section 6). */
export async function returnInvoice(id: string, reason: string): Promise<Result> {
  const user = await requireUser();
  if (!reason || reason.trim().length < 3) {
    return { ok: false, error: "Explain what needs correcting before returning it." };
  }

  const db = createAdminClient();
  const { data: inv } = await db
    .from("invoices").select("id, type, state, current_stage, finance_ref, created_by").eq("id", id).single();
  if (!inv) return { ok: false, error: "Invoice not found." };
  if (inv.state !== "in_review") return { ok: false, error: "This invoice is not awaiting approval." };

  const cfg = TYPES[inv.type as InvoiceType];
  const stage = cfg.stages[inv.current_stage];
  if (!stage || !hasRole(user, stage.key)) {
    return { ok: false, error: `Only ${stage?.label ?? "the current approver"} can return this invoice.` };
  }

  // The workflow resumes at this same stage; earlier signatures are kept.
  await db.from("invoices").update({
    state: "returned",
    was_returned: true,
    last_return_reason: reason.trim(),
    last_returned_by: user.fullName,
    last_returned_stage: stage.key,
  }).eq("id", id);

  await log(id, user, `Returned by ${stage.label}`, reason.trim());

  const { data: creator } = await db.from("profiles").select("email").eq("id", inv.created_by).single();
  const url = invoiceLink(await appUrl(), id);
  await sendMail({
    invoiceId: id,
    to: [creator?.email ?? ""],
    subject: `Returned for correction: ${inv.finance_ref ?? "invoice"}`,
    body:
      `${inv.finance_ref ?? "Your invoice"} was returned by ${user.fullName} (${stage.label}).\n\n` +
      `Reason: ${reason.trim()}\n\nOpen it here: ${url}\n\n` +
      `Once corrected, resubmit it - it resumes at the ${stage.label} stage.`,
    kind: "return",
  });

  revalidatePath(`/invoices/${id}`);
  return { ok: true };
}

// -------------------------------------------------------------- finance

export async function setFinanceStatus(
  id: string,
  status: "pending_payment" | "approved" | "paid"
): Promise<Result> {
  const user = await requireUser();
  if (!hasRole(user, "finance")) return { ok: false, error: "Only Finance can set the payment status." };

  const db = createAdminClient();
  const { data: inv } = await db.from("invoices").select("state, finance_ref").eq("id", id).single();
  if (!inv) return { ok: false, error: "Invoice not found." };
  if (inv.state !== "routed") return { ok: false, error: "This invoice has not completed its approval chain yet." };

  await db.from("invoices").update({
    finance_status: status,
    finance_status_date: isoDate(),
    finance_status_by: user.id,
  }).eq("id", id);

  const labels = { pending_payment: "Pending Payment", approved: "Approved", paid: "Paid" };
  await log(id, user, "Finance status set", labels[status]);
  revalidatePath(`/invoices/${id}`);
  revalidatePath("/");
  return { ok: true };
}

/** Vendor Payment Advice (spec section 7). Not available for General Journal. */
export async function sendPaymentAdvice(id: string, note: string): Promise<Result> {
  const user = await requireUser();
  if (!hasRole(user, "finance")) return { ok: false, error: "Only Finance can send a payment advice." };

  const db = createAdminClient();
  const { data: inv } = await db
    .from("invoices")
    .select("id, type, finance_ref, kind_of_payment, vendor_id, state")
    .eq("id", id)
    .single();
  if (!inv) return { ok: false, error: "Invoice not found." };

  const cfg = TYPES[inv.type as InvoiceType];
  if (!cfg.paymentAdvice) {
    return { ok: false, error: "Payment advice does not apply to General Journal entries." };
  }
  if (inv.state !== "routed") {
    return { ok: false, error: "Send the payment advice once the invoice has been fully approved." };
  }

  const { data: budgetHolders } = await db
    .from("approvers").select("email").eq("stage", "pm").eq("active", true);
  const holderEmails = (budgetHolders ?? []).map((r) => r.email ?? "");

  let to: string[];
  if (inv.kind_of_payment === "Bulk Payment") {
    // Bulk goes only to the Budget Holders
    to = holderEmails;
  } else {
    const { data: vendor } = inv.vendor_id
      ? await db.from("vendors").select("email").eq("id", inv.vendor_id).single()
      : { data: null };
    const { data: procurement } = await db
      .from("procurement_staff").select("email").eq("active", true);
    to = [vendor?.email ?? "", ...(procurement ?? []).map((r) => r.email ?? ""), ...holderEmails];
  }

  const { data: lines } = await db.from("invoice_lines").select("*").eq("invoice_id", id);
  const total = invoiceTotal(inv.type as InvoiceType, (lines ?? []) as Line[]);

  // Name the payment advice attachments in the message. The files themselves
  // stay behind sign-in rather than riding along on the email.
  // Tolerates migration 0003 not being applied yet: no column, no attachments.
  const { data: adviceDocs } = await db
    .from("invoice_documents")
    .select("file_name, kind")
    .eq("invoice_id", id)
    .eq("kind", "advice")
    .order("uploaded_at")
    .then((r) => (r.error ? { data: null } : r));

  const attachmentNote =
    adviceDocs && adviceDocs.length > 0
      ? `\nAttached document${adviceDocs.length === 1 ? "" : "s"}:\n` +
        adviceDocs.map((d) => `  - ${d.file_name}`).join("\n") +
        `\n(open the invoice to download)\n`
      : "";

  const res = await sendMail({
    invoiceId: id,
    to,
    subject: `Payment advice: ${inv.finance_ref ?? "CRS payment"}`,
    body:
      `Payment advice for ${inv.finance_ref ?? "this payment"} (${cfg.label}).\n\n` +
      `Amount: ${money(total)}\n\n${note || ""}\n${attachmentNote}\n` +
      `Open it here: ${invoiceLink(await appUrl(), id)}`,
    kind: "payment_advice",
  });

  if (!res.ok) {
    return {
      ok: false,
      error:
        res.error === "No recipient with an email on file"
          ? "Nobody in the recipient list has an email on file. Add one under Manage Lists."
          : res.error,
    };
  }

  await db.from("invoices").update({
    payment_advice_note: note,
    payment_advice_sent_at: new Date().toISOString(),
  }).eq("id", id);
  await log(id, user, "Payment advice sent", `${to.filter(Boolean).length} recipient(s)`);

  revalidatePath(`/invoices/${id}`);
  return { ok: true };
}

// ------------------------------------------------ documents & signatures
//
// Spec sections 8 and 9. Both buckets are private: the browser never touches
// storage directly. Uploads and download links go through these actions, which
// enforce the same workflow rules as the rest of the chain.

const MAX_DOC_BYTES = 10 * 1024 * 1024;
const MAX_SIG_BYTES = 2 * 1024 * 1024;

/** Strip anything that could escape the bucket prefix or confuse storage. */
function safeName(name: string): string {
  return (name || "file")
    .replace(/[^\w.\- ]+/g, "_")
    .replace(/\s+/g, "_")
    .slice(-120);
}

export type DocumentKind = "support" | "advice";

/**
 * Attach a file to an invoice.
 *
 * 'support' - the requestor's supporting documents, while the invoice is still
 *             open for editing (spec section 9).
 * 'advice'  - Finance's payment-advice attachments (proof of payment, transfer
 *             slip), which only make sense once the invoice has been routed.
 */
export async function uploadDocument(
  invoiceId: string,
  formData: FormData,
  kind: DocumentKind = "support"
): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose a file to attach." };
  }
  if (file.size > MAX_DOC_BYTES) {
    return { ok: false, error: "That file is larger than 10 MB. Attach a smaller copy." };
  }

  const { data: inv } = await db
    .from("invoices").select("id, type, state, created_by").eq("id", invoiceId).single();
  if (!inv) return { ok: false, error: "Invoice not found." };

  if (kind === "advice") {
    if (!TYPES[inv.type as InvoiceType].paymentAdvice) {
      return { ok: false, error: "Payment advice does not apply to General Journal entries." };
    }
    if (!hasRole(user, "finance")) {
      return { ok: false, error: "Only Finance can attach payment advice documents." };
    }
    if (inv.state !== "routed") {
      return { ok: false, error: "Attach payment advice documents once the invoice has been fully approved." };
    }
  } else {
    const editable = inv.state === "draft" || inv.state === "returned";
    if (!editable || (inv.created_by !== user.id && !user.isAdmin)) {
      return { ok: false, error: "Documents can only be attached while the invoice is with the requestor." };
    }
  }

  const folder = kind === "advice" ? "advice" : "support";
  const path = `${invoiceId}/${folder}/${crypto.randomUUID()}-${safeName(file.name)}`;
  const { error: upErr } = await db.storage
    .from(DOCS_BUCKET)
    .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (upErr) return { ok: false, error: upErr.message };

  // 'kind' is only written for advice documents, so supporting documents keep
  // working on a database where migration 0003 has not been applied yet.
  const row: Record<string, unknown> = {
    invoice_id: invoiceId,
    file_name: file.name,
    storage_path: path,
    size_bytes: file.size,
    content_type: file.type || null,
    uploaded_by: user.id,
  };
  if (kind === "advice") row.kind = "advice";

  const { error } = await db.from("invoice_documents").insert(row);
  if (error) {
    await db.storage.from(DOCS_BUCKET).remove([path]);
    if (/column .*kind.* does not exist|'kind' column/i.test(error.message)) {
      return {
        ok: false,
        error:
          "The database is missing the payment advice column. Run supabase/migrations/0003_advice_documents.sql in the Supabase SQL editor, then try again.",
      };
    }
    return { ok: false, error: error.message };
  }

  await log(
    invoiceId,
    user,
    kind === "advice" ? "Payment advice document attached" : "Document attached",
    file.name
  );
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

export async function removeDocument(invoiceId: string, documentId: string): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const { data: doc } = await db
    .from("invoice_documents").select("id, storage_path, file_name, invoice_id, kind").eq("id", documentId).single();
  if (!doc || doc.invoice_id !== invoiceId) return { ok: false, error: "Document not found." };

  const { data: inv } = await db
    .from("invoices").select("state, created_by").eq("id", invoiceId).single();
  if (!inv) return { ok: false, error: "Invoice not found." };

  if (doc.kind === "advice") {
    if (!hasRole(user, "finance")) {
      return { ok: false, error: "Only Finance can remove payment advice documents." };
    }
  } else {
    const editable = inv.state === "draft" || inv.state === "returned";
    if (!editable || (inv.created_by !== user.id && !user.isAdmin)) {
      return { ok: false, error: "Documents can only be removed while the invoice is with the requestor." };
    }
  }

  await db.storage.from(DOCS_BUCKET).remove([doc.storage_path]);
  await db.from("invoice_documents").delete().eq("id", documentId);

  await log(invoiceId, user, "Document removed", doc.file_name);
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

/**
 * Attach a signature image to one approval step (spec section 8, amended:
 * a scanned/photographed signature image rather than a signed PDF, so it can
 * render inline on the voucher and on the printed copy).
 *
 * The originator's own signature is stored as a stage row keyed 'requestor',
 * which sits outside the numbered approval chain.
 *
 * The upload stays optional - it does not block Submit, matching the
 * prototype. Making it mandatory is a business decision still open in the spec.
 */
const SIG_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function uploadSignature(
  invoiceId: string,
  stage: StageKey,
  formData: FormData
): Promise<Result> {
  const user = await requireUser();
  const db = createAdminClient();

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Choose a signature image." };
  }

  const ext = SIG_TYPES[file.type];
  if (!ext) {
    return { ok: false, error: "The signature must be a PNG, JPEG or WebP image." };
  }
  if (file.size > MAX_SIG_BYTES) {
    return { ok: false, error: "That image is larger than 2 MB. Attach a smaller copy." };
  }

  const { data: inv } = await db
    .from("invoices").select("id, type, state, current_stage, created_by").eq("id", invoiceId).single();
  if (!inv) return { ok: false, error: "Invoice not found." };

  if (stage === "requestor") {
    const editable = inv.state === "draft" || inv.state === "returned";
    if (!editable || (inv.created_by !== user.id && !user.isAdmin)) {
      return { ok: false, error: "You can only add your signature before the invoice is submitted." };
    }
  } else {
    const current = TYPES[inv.type as InvoiceType].stages[inv.current_stage];
    if (inv.state !== "in_review" || current?.key !== stage) {
      return { ok: false, error: "You can only sign while the invoice is at your stage." };
    }
    if (!hasRole(user, stage)) {
      return { ok: false, error: `Only ${current.label} can sign at this stage.` };
    }
  }

  const path = `${invoiceId}/${stage}-${crypto.randomUUID()}.${ext}`;
  const { error: upErr } = await db.storage
    .from(SIG_BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return { ok: false, error: upErr.message };

  // Replace any signature previously attached to this step.
  const { data: existing } = await db
    .from("invoice_stages").select("id, signature_path").eq("invoice_id", invoiceId).eq("stage", stage).maybeSingle();

  if (existing) {
    if (existing.signature_path) {
      await db.storage.from(SIG_BUCKET).remove([existing.signature_path]);
    }
    await db.from("invoice_stages").update({ signature_path: path }).eq("id", existing.id);
  } else {
    await db.from("invoice_stages").insert({
      invoice_id: invoiceId,
      stage,
      stage_order: -1, // originator sits outside the numbered chain
      state: "awaiting",
      signature_path: path,
    });
  }

  await log(invoiceId, user, "Signature attached", `${stage} - ${file.name}`);
  revalidatePath(`/invoices/${invoiceId}`);
  return { ok: true };
}

// --------------------------------------------------------- manage lists

const LIST_TABLES = [
  "requestors", "employees", "vendors", "procurement_staff",
  "bank_accounts", "poet_values", "approvers", "routing_recipients",
] as const;
export type ListTable = (typeof LIST_TABLES)[number];

export async function addListRow(table: ListTable, row: Record<string, unknown>): Promise<Result> {
  const user = await requireUser();
  if (!user.isAdmin) return { ok: false, error: "Only an administrator can change the reference lists." };
  if (!LIST_TABLES.includes(table)) return { ok: false, error: "Unknown list." };

  const db = createAdminClient();

  // Spec section 13: adding an email for an existing approver updates it
  // rather than creating a duplicate.
  if (table === "approvers" && row.stage && row.name) {
    const { data: existing } = await db
      .from("approvers").select("id").eq("stage", row.stage).eq("name", row.name).maybeSingle();
    if (existing) {
      const { error } = await db.from("approvers").update({ email: row.email ?? null }).eq("id", existing.id);
      if (error) return { ok: false, error: error.message };
      revalidatePath("/lists");
      return { ok: true };
    }
  }

  const { error } = await db.from(table).insert(row);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/lists");
  return { ok: true };
}

export async function removeListRow(table: ListTable, id: number): Promise<Result> {
  const user = await requireUser();
  if (!user.isAdmin) return { ok: false, error: "Only an administrator can change the reference lists." };
  if (!LIST_TABLES.includes(table)) return { ok: false, error: "Unknown list." };

  const db = createAdminClient();
  const { error } = await db.from(table).delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/lists");
  return { ok: true };
}

export async function saveAppUrl(url: string): Promise<Result> {
  const user = await requireUser();
  if (!user.isAdmin) return { ok: false, error: "Only an administrator can change app settings." };

  const db = createAdminClient();
  const { error } = await db.from("app_settings").update({ app_url: url.trim() }).eq("id", 1);
  if (error) return { ok: false, error: error.message };
  revalidatePath("/lists");
  return { ok: true };
}
