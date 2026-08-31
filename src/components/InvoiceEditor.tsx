"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  TYPES, PRIORITIES, PAYMENT_TYPES, PAYMENT_KINDS,
  type InvoiceType, type StageKey,
} from "@/lib/invoice-config";
import {
  sumAmount, sumDebit, sumCredit, receivedAmount, isBalanced, money, type Line,
} from "@/lib/totals";
import {
  saveInvoice, submitInvoice, signStage, returnInvoice,
  setFinanceStatus, sendPaymentAdvice,
  uploadDocument, removeDocument, uploadSignature,
} from "@/lib/actions";
import StatusPill from "./StatusPill";
import PoetTable from "./PoetTable";
import StageBlock from "./StageBlock";
import FileUpload from "./FileUpload";
import SignatureMark from "./SignatureMark";

type Master = {
  requestors: { id: number; ext_id: string; name: string; email: string | null; department: string | null }[];
  employees: { id: number; ext_id: string; name: string; department: string | null }[];
  vendors: { id: number; name: string; email: string | null }[];
  bankAccounts: { id: number; title: string; number: string }[];
  poet: Record<string, string[]>;
  approvers: { id: number; stage: StageKey; name: string; email: string | null }[];
};

type StageRow = {
  id: string; stage: StageKey; stage_order: number; state: string;
  signer_name: string | null; signed_at: string | null; signature_path: string | null;
};

type LogRow = { id: number; at: string; actor: string; action: string; detail: string | null };

type Attachment = {
  id: string;
  file_name: string;
  size_bytes: number | null;
  url: string | null;
};

export default function InvoiceEditor({
  user, invoice, type, lines: initialLines, stages, log,
  documents, adviceDocuments, signatureUrls, master,
}: {
  user: { id: string; fullName: string; roles: StageKey[]; isAdmin: boolean };
  invoice: Record<string, any>;
  type: InvoiceType;
  lines: Line[];
  stages: StageRow[];
  log: LogRow[];
  documents: Attachment[];
  adviceDocuments: Attachment[];
  signatureUrls: Record<string, string>;
  master: Master;
}) {
  const cfg = TYPES[type];
  const router = useRouter();
  const [pending, start] = useTransition();
  const [header, setHeader] = useState<Record<string, any>>(invoice);
  const [lines, setLines] = useState<Line[]>(
    initialLines.length ? initialLines : [{ line_no: 1 }]
  );
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [signerName, setSignerName] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [advice, setAdvice] = useState(invoice.payment_advice_note ?? "");

  const set = (k: string, v: unknown) => setHeader((h) => ({ ...h, [k]: v }));

  const isOwner = invoice.created_by === user.id;
  const isDraft = invoice.state === "draft" || invoice.state === "returned";
  const ownerCanEdit = isDraft && (isOwner || user.isAdmin);

  const currentStage = cfg.stages[invoice.current_stage] ?? null;
  const hasRole = (r: StageKey) => user.isAdmin || user.roles.includes(r);
  const myTurn = invoice.state === "in_review" && currentStage && hasRole(currentStage.key);

  // Spec 4.1: the Checker can correct POET coding while it is their turn.
  const checkerCanEditPoet =
    type === "payment_request" && invoice.state === "in_review" &&
    currentStage?.key === "checked" && hasRole("checked");

  const poetEditable = ownerCanEdit || checkerCanEditPoet;

  const totals = useMemo(() => {
    const amount = sumAmount(lines);
    const debit = sumDebit(lines);
    const credit = sumCredit(lines);
    return {
      amount, debit, credit,
      received: receivedAmount({
        type, lines, liqType: header.liq_type, cashAdvanceTaken: header.cash_advance_taken,
      }),
      balanced: isBalanced(lines),
    };
  }, [lines, type, header.liq_type, header.cash_advance_taken]);

  /** Chip list shared by the supporting documents panel and the payment advice. */
  const attachmentChips = (docs: Attachment[], canRemove: boolean) => (
    <ul className="flex flex-wrap gap-2">
      {docs.map((d) => (
        <li
          key={d.id}
          className="flex items-center gap-2 text-[12px] bg-surface-2 border border-line rounded-full pl-3 pr-1.5 py-1"
        >
          {d.url ? (
            <a href={d.url} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              {d.file_name}
            </a>
          ) : (
            <span>{d.file_name}</span>
          )}
          {d.size_bytes ? (
            <span className="text-ink-3 num">{Math.max(1, Math.round(d.size_bytes / 1024))} KB</span>
          ) : null}
          {canRemove && (
            <button
              className="text-ink-3 hover:text-red text-sm leading-none px-1 no-print"
              title={`Remove ${d.file_name}`}
              disabled={pending}
              onClick={() => run(() => removeDocument(invoice.id, d.id), "Document removed.")}
            >
              ×
            </button>
          )}
        </li>
      ))}
    </ul>
  );

  // The originator's signature lives in a stage row keyed 'requestor'.
  const requestorSigPath = stages.find((s) => s.stage === "requestor")?.signature_path ?? null;
  const requestorSigUrl = requestorSigPath ? signatureUrls[requestorSigPath] ?? null : null;

  const selectedRequestor = master.requestors.find((r) => r.id === Number(header.requestor_id));
  const selectedEmployee = master.employees.find((e) => e.id === Number(header.employee_id));
  const selectedVendor = master.vendors.find((v) => v.id === Number(header.vendor_id));

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, okText: string) {
    start(async () => {
      setMessage(null);
      const res = await fn();
      if (res.ok) {
        setMessage({ tone: "ok", text: okText });
        router.refresh();
      } else {
        setMessage({ tone: "bad", text: res.error ?? "Something went wrong." });
      }
    });
  }

  const save = () =>
    run(() => saveInvoice(invoice.id, header, lines, invoice.version), "Saved.");

  // --------------------------------------------------------------- fields
  const F = ({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) => (
    <div className={`field ${full ? "col-span-full" : ""}`}>
      <label>{label}</label>
      {children}
    </div>
  );

  const ro = (v: unknown) => (
    <input className="input num" readOnly value={(v as string) ?? ""} />
  );

  const text = (k: string, opts: { type?: string; disabled?: boolean } = {}) => (
    <input
      className="input"
      type={opts.type ?? "text"}
      value={header[k] ?? ""}
      disabled={opts.disabled ?? !ownerCanEdit}
      onChange={(e) => set(k, e.target.value)}
    />
  );

  const select = (k: string, options: { value: string | number; label: string }[]) => (
    <select
      className="input"
      value={header[k] ?? ""}
      disabled={!ownerCanEdit}
      onChange={(e) => set(k, e.target.value)}
    >
      <option value="">— select —</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );

  return (
    <>
      {/* ------------------------------------------------------ header bar */}
      <div className="flex items-start gap-4 flex-wrap mb-5">
        <div className="flex-1 min-w-[260px]">
          <p className="eyebrow">{cfg.label}</p>
          <h1 className="text-2xl mt-1.5 num">{invoice.finance_ref ?? "Unnumbered draft"}</h1>
          <div className="flex items-center gap-2 mt-2 flex-wrap">
            <StatusPill state={invoice.state} financeStatus={invoice.finance_status} />
            {invoice.state === "in_review" && currentStage && (
              <span className="text-[12px] text-ink-3">Awaiting {currentStage.label}</span>
            )}
          </div>
        </div>

        <div className="flex gap-2 no-print">
          <button className="btn btn-ghost" onClick={() => window.print()}>Print</button>
          {poetEditable && (
            <button className="btn" onClick={save} disabled={pending}>
              {pending ? "Saving..." : "Save"}
            </button>
          )}
        </div>
      </div>

      {message && (
        <div
          className={`mb-4 px-3.5 py-3 rounded-md border text-[13px] ${
            message.tone === "ok"
              ? "bg-green-soft border-green text-green"
              : "bg-red-soft border-red text-red"
          }`}
          role="status"
        >
          {message.text}
        </div>
      )}

      {invoice.state === "returned" && invoice.last_return_reason && (
        <div className="mb-4 px-3.5 py-3 rounded-md border border-red bg-red-soft text-red text-[13px]">
          <b>Returned by {invoice.last_returned_by}.</b> {invoice.last_return_reason}
          <div className="text-[12px] mt-1 opacity-80">
            Correct it and resubmit — it resumes at the stage that returned it.
          </div>
        </div>
      )}

      {/* -------------------------------------------- section 2: references */}
      <section className="panel mb-5">
        <div className="panel-head">
          <span className="sec-tag">§2</span>
          <h2>Automated references</h2>
          {cfg.headerType && (
            <select
              className="input max-w-[220px]"
              value={header[type === "general_journal" ? "gj_type" : type === "liquidation" ? "liq_type" : "cr_type"] ?? ""}
              disabled={!ownerCanEdit}
              onChange={(e) =>
                set(type === "general_journal" ? "gj_type" : type === "liquidation" ? "liq_type" : "cr_type", e.target.value)
              }
            >
              <option value="">{cfg.headerType.label} — select —</option>
              {cfg.headerType.options.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
          )}
        </div>

        <div className="p-4 grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
          {type === "payment_request" && (
            <>
              <F label="Date of request">{ro(invoice.date_of_request)}</F>
              <F label="Priority">{select("priority", PRIORITIES.map((p) => ({ value: p, label: p })))}</F>
              <F label="Finance reference">{ro(invoice.finance_ref)}</F>
              <F label="Reference_Ops">{ro(invoice.reference_ops)}</F>
              <F label="Budget number">{text("budget_number")}</F>
            </>
          )}

          {(type === "cash_advance" || type === "liquidation") && (
            <>
              <F label="Payment reference">{ro(invoice.finance_ref)}</F>
              <F label="Date of request">{ro(invoice.date_of_request)}</F>
              <F label="Priority">{select("priority", PRIORITIES.map((p) => ({ value: p, label: p })))}</F>
              <F label="Bank account">
                {select("bank_account_id", master.bankAccounts.map((b) => ({
                  value: b.id, label: `${b.title} — ${b.number}`,
                })))}
              </F>
              {type === "liquidation" && <F label="Cash advance reference">{text("cash_advance_reference")}</F>}
              {(type === "cash_advance" || header.liq_type === "Liquidation") && (
                <F label="INSIGHT reference">{text("insight_reference")}</F>
              )}
            </>
          )}

          {type === "general_journal" && (
            <>
              <F label="Transaction reference no.">{ro(invoice.finance_ref)}</F>
              {header.gj_type === "Cash Advance" && (
                <>
                  <F label="Cash advance taken">{text("cash_advance_taken", { type: "number" })}</F>
                  <F label="Cash advance reference">{text("cash_advance_reference")}</F>
                  <F label="INSIGHT reference">{text("insight_reference")}</F>
                </>
              )}
              {(header.gj_type === "Prepayment" || header.gj_type === "Advance to vendor") && (
                <>
                  <F label="Prepayment / advance amount">{text("prepayment_amount", { type: "number" })}</F>
                  <F label="Payment request reference">{text("payment_request_reference")}</F>
                </>
              )}
            </>
          )}

          {type === "cash_receipt" && (
            <>
              <F label="Reference">{ro(header.receipt_number ? `LR-INV_CR-${header.receipt_number}` : "")}</F>
              <F label="Receipt number">{text("receipt_number")}</F>
              <F label="Accounting date">{text("accounting_date", { type: "date" })}</F>
              <F label="Receipt date">{text("receipt_date", { type: "date" })}</F>
              <F label="Bank account">
                {select("bank_account_id", master.bankAccounts.map((b) => ({
                  value: b.id, label: `${b.title} — ${b.number}`,
                })))}
              </F>
            </>
          )}

          <F label="Accounting period">{text("accounting_period", { type: "month" })}</F>
          {type !== "cash_receipt" && <F label="Voucher date">{text("voucher_date", { type: "date" })}</F>}
        </div>
      </section>

      {/* --------------------------------------- section 2A: justification */}
      <section className="panel mb-5">
        <div className="panel-head">
          <span className="sec-tag">§2A</span>
          <h2>{type === "cash_receipt" ? "Description" : "Payment justification"}</h2>
        </div>
        <div className="p-4">
          <textarea
            className="input min-h-[80px]"
            value={header.payment_justification ?? ""}
            disabled={!ownerCanEdit}
            onChange={(e) => set("payment_justification", e.target.value)}
            placeholder="What is this payment for?"
          />
        </div>
      </section>

      {/* ----------------------------------------------- section 3: parties */}
      {type !== "general_journal" && (
        <section className="panel mb-5">
          <div className="panel-head">
            <span className="sec-tag">§3</span>
            <h2>
              {type === "payment_request" ? "Requestor, vendor & payment"
                : type === "cash_receipt" ? "Customer details"
                : "Employee & advance details"}
            </h2>
          </div>

          <div className="p-4 grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
            {type === "payment_request" && (
              <>
                <F label="Requested by">
                  {select("requestor_id", master.requestors.map((r) => ({ value: r.id, label: r.name })))}
                </F>
                <F label="Department">{ro(selectedRequestor?.department)}</F>
                <F label="Vendor ID">
                  {select("vendor_id", master.vendors.map((v) => ({ value: v.id, label: v.name })))}
                </F>
                <F label="Pay to the order of">{ro(selectedVendor?.name)}</F>
                <F label="Currency">{ro(header.currency ?? "USD")}</F>
                <F label="Type of payment">
                  {select("type_of_payment", PAYMENT_TYPES.map((p) => ({ value: p, label: p })))}
                </F>
                <F label="Kind of payment">
                  {select("kind_of_payment", PAYMENT_KINDS.map((p) => ({ value: p, label: p })))}
                </F>
                <F label="Vendor invoice #">{text("vendor_invoice_number")}</F>

                {header.type_of_payment === "Wire Transfer" && (
                  <>
                    <F label="Account title">{text("wire_title")}</F>
                    <F label="Account number">{text("wire_account")}</F>
                    <F label="Bank name">{text("wire_bank")}</F>
                    <F label="Bank address">{text("wire_address")}</F>
                  </>
                )}
              </>
            )}

            {(type === "cash_advance" || type === "liquidation") && (
              <>
                <F label="Employee name">
                  {select("employee_id", master.employees.map((e) => ({ value: e.id, label: e.name })))}
                </F>
                <F label="Employee ID">{ro(selectedEmployee?.ext_id)}</F>
                <F label="Department">{ro(selectedEmployee?.department)}</F>
                {type === "liquidation" && header.liq_type === "Liquidation" && (
                  <F label="Cash advance taken">{text("cash_advance_taken", { type: "number" })}</F>
                )}
                <F label="Received the amount of">{ro(money(totals.received))}</F>
                <F label="Currency">{ro(header.currency ?? "USD")}</F>
              </>
            )}

            {type === "cash_receipt" && (
              <>
                <F label="Customer name">{text("customer_name")}</F>
                <F label="Customer ID">{text("customer_id")}</F>
              </>
            )}
          </div>
        </section>
      )}

      {/* ------------------------------------------ section 4: POET coding */}
      <section className="panel mb-5">
        <div className="panel-head">
          <span className="sec-tag">§4</span>
          <h2>POET coding &amp; supporting documents</h2>
          {checkerCanEditPoet && !ownerCanEdit && (
            <span className="pill pill-pend">Checker may correct coding</span>
          )}
        </div>

        <PoetTable
          columns={cfg.poet}
          lines={lines}
          setLines={setLines}
          editable={poetEditable}
          poet={master.poet}
          vendors={master.vendors}
          receiptNumber={header.receipt_number ?? ""}
          totals={totals}
          config={cfg}
        />

        <div className="px-4 pb-4 flex flex-col gap-3">
          <p className="eyebrow">Attached documents</p>

          {documents.length === 0 ? (
            <p className="text-[12.5px] text-ink-3">No documents attached yet.</p>
          ) : (
            attachmentChips(documents, ownerCanEdit)
          )}

          {ownerCanEdit && (
            <FileUpload
              label="+ Attach document"
              onUpload={(fd) => uploadDocument(invoice.id, fd)}
            />
          )}
        </div>
      </section>

      {/* -------------------------------------------- section 1: routing */}
      <section className="panel mb-5">
        <div className="panel-head">
          <span className="sec-tag">§1</span>
          <h2>Submission &amp; review routing</h2>
        </div>

        <div className="p-4 grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(250px,1fr))]">
          {/* originator */}
          <div className={`rounded-md border p-3.5 flex flex-col gap-2.5 ${
            invoice.state === "draft" ? "border-accent" : "border-transparent bg-green-soft"
          }`}>
            <div className="flex items-center gap-2">
              <b className="text-[12px] uppercase tracking-[0.1em] flex-1">{cfg.originatorLabel}</b>
              {invoice.state !== "draft" && invoice.state !== "returned" && (
                <span className="pill pill-appr">Signed</span>
              )}
            </div>

            {isDraft ? (
              <>
                <select
                  className="input"
                  value={signerName}
                  onChange={(e) => setSignerName(e.target.value)}
                  disabled={!ownerCanEdit}
                >
                  <option value="">Select your name</option>
                  {master.requestors.map((r) => (
                    <option key={r.id} value={r.name}>{r.name}</option>
                  ))}
                </select>

                <SignatureMark url={requestorSigUrl} name={signerName || null} />

                {ownerCanEdit && (
                  <FileUpload
                    label={requestorSigUrl ? "Replace signature image" : "Add signature image"}
                    accept="image/png,image/jpeg,image/webp"
                    compact
                    onUpload={(fd) => uploadSignature(invoice.id, "requestor", fd)}
                  />
                )}

                <button
                  className="btn no-print"
                  disabled={pending || !ownerCanEdit || !signerName}
                  onClick={() =>
                    run(async () => {
                      const saved = await saveInvoice(invoice.id, header, lines, invoice.version);
                      if (!saved.ok) return saved;
                      return submitInvoice(invoice.id, signerName);
                    }, "Submitted to the next level.")
                  }
                >
                  {invoice.state === "returned" ? "Resubmit" : "Submit to next level"}
                </button>
              </>
            ) : (
              <>
                <SignatureMark url={requestorSigUrl} name={user.fullName} />
                <p className="font-serif italic text-[19px]">{user.fullName}</p>
              </>
            )}
          </div>

          {/* approval stages */}
          {cfg.stages.map((stage, i) => {
            const row = stages.find((s) => s.stage === stage.key);
            const names =
              stage.source === "requestors"
                ? master.requestors.map((r) => r.name)
                : master.approvers.filter((a) => a.stage === stage.key).map((a) => a.name);

            return (
              <StageBlock
                key={stage.key}
                label={stage.label}
                names={names}
                signed={row?.state === "signed"}
                signerName={row?.signer_name ?? null}
                signedAt={row?.signed_at ?? null}
                isTurn={invoice.state === "in_review" && invoice.current_stage === i}
                canAct={!!myTurn && invoice.current_stage === i}
                pending={pending}
                onSign={(name) => run(() => signStage(invoice.id, name), `${stage.label} signed.`)}
                onReturn={(reason) =>
                  run(() => returnInvoice(invoice.id, reason), "Returned to the requestor.")
                }
                onUploadSignature={(fd) => uploadSignature(invoice.id, stage.key, fd)}
                signatureUrl={row?.signature_path ? signatureUrls[row.signature_path] ?? null : null}
                originatorLabel={cfg.originatorLabel}
              />
            );
          })}
        </div>
      </section>

      {/* --------------------------------------------------- finance block */}
      {invoice.state === "routed" && (
        <section className="panel mb-5">
          <div className="panel-head">
            <h2>Finance</h2>
            {invoice.finance_status === "paid" && (
              <div className="stamp text-center">
                <span className="block text-[10px] uppercase tracking-[0.14em] font-sans">
                  CRS Liberia
                </span>
                <b className="text-[26px] block leading-tight">PAID</b>
                <span className="block text-[10px] font-sans num">{invoice.finance_status_date}</span>
              </div>
            )}
          </div>

          <div className="p-4 flex flex-col gap-4">
            <div className="grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]">
              <div className="field">
                <label>Payment status</label>
                <select
                  className="input"
                  value={invoice.finance_status ?? ""}
                  disabled={!hasRole("finance") || pending}
                  onChange={(e) =>
                    run(
                      () => setFinanceStatus(invoice.id, e.target.value as "pending_payment" | "approved" | "paid"),
                      "Payment status updated."
                    )
                  }
                >
                  <option value="">— not set —</option>
                  <option value="pending_payment">Pending payment</option>
                  <option value="approved">Approved</option>
                  <option value="paid">Paid</option>
                </select>
              </div>
              {invoice.finance_status_date && (
                <div className="field">
                  <label>Status date</label>
                  {ro(invoice.finance_status_date)}
                </div>
              )}
            </div>

            {cfg.paymentAdvice && (
              <div className="field">
                <label>Vendor payment advice</label>
                <textarea
                  className="input"
                  value={advice}
                  disabled={!hasRole("finance")}
                  onChange={(e) => setAdvice(e.target.value)}
                  placeholder="Note to include with the payment advice."
                />

                {/* Proof of payment, transfer slip, remittance confirmation. */}
                <div className="mt-3 flex flex-col gap-2">
                  <label>Attached document</label>
                  {adviceDocuments.length === 0 ? (
                    <p className="text-[12.5px] text-ink-3">
                      {hasRole("finance")
                        ? "Attach proof of payment or a transfer slip to send with this advice."
                        : "No document attached."}
                    </p>
                  ) : (
                    attachmentChips(adviceDocuments, hasRole("finance"))
                  )}
                  {hasRole("finance") && invoice.state === "routed" && (
                    <FileUpload
                      label="+ Attach document"
                      compact
                      onUpload={(fd) => uploadDocument(invoice.id, fd, "advice")}
                    />
                  )}
                </div>

                <div className="flex items-center gap-3 mt-3 flex-wrap no-print">
                  <button
                    className="btn"
                    disabled={!hasRole("finance") || pending}
                    onClick={() =>
                      run(() => sendPaymentAdvice(invoice.id, advice), "Payment advice sent.")
                    }
                  >
                    Send payment advice
                  </button>
                  {invoice.payment_advice_sent_at && (
                    <span className="text-[12px] text-ink-3">
                      Last sent {new Date(invoice.payment_advice_sent_at).toLocaleString()}
                    </span>
                  )}
                  {header.kind_of_payment === "Bulk Payment" && (
                    <span className="text-[12px] text-ink-3">
                      Bulk payment — goes to the budget holders only.
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ---------------------------------------------------- activity log */}
      <section className="panel no-print">
        <div className="panel-head">
          <h2>Activity</h2>
        </div>
        <ul className="p-4 flex flex-col gap-2 text-[12.5px] text-ink-2">
          {log.length === 0 && <li className="text-ink-3">Nothing recorded yet.</li>}
          {log.map((l) => (
            <li key={l.id} className="flex gap-3 pl-3 border-l-2 border-line">
              <time className="num text-[11.5px] text-ink-3 whitespace-nowrap">
                {new Date(l.at).toLocaleString()}
              </time>
              <span>
                <b>{l.actor}</b> — {l.action}
                {l.detail ? `: ${l.detail}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
