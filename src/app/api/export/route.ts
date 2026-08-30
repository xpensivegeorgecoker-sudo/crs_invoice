import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { TYPES, type InvoiceType } from "@/lib/invoice-config";
import { invoiceTotal, poetCode, codeOf, type Line } from "@/lib/totals";

/**
 * "Download all invoices" (spec section 10), generated server-side from the
 * database rather than in the browser. Filters: from, to, type.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const url = new URL(request.url);
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  const type = url.searchParams.get("type");

  let query = supabase
    .from("invoices")
    .select(
      "*, vendors(name, ext_id), employees(name, ext_id), requestors(name, ext_id), " +
        "bank_accounts(title, number), profiles!invoices_created_by_fkey(full_name), " +
        "invoice_lines(*), invoice_stages(*), invoice_documents(id)"
    )
    .order("created_at", { ascending: true });

  if (from) query = query.gte("created_at", `${from}T00:00:00Z`);
  if (to) query = query.lte("created_at", `${to}T23:59:59Z`);
  if (type && type !== "all") query = query.eq("type", type);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (data ?? []) as unknown as Record<string, any>[];
  const wb = new ExcelJS.Workbook();
  wb.creator = "CRS Invoice Automation";
  wb.created = new Date();

  // ------------------------------------------------------ sheet 1: Invoices
  const s1 = wb.addWorksheet("Invoices");
  s1.columns = [
    { header: "Finance Reference", key: "ref", width: 22 },
    { header: "Reference_Ops", key: "refops", width: 20 },
    { header: "Type", key: "type", width: 20 },
    { header: "Header Type", key: "htype", width: 18 },
    { header: "Date of Request", key: "dor", width: 14 },
    { header: "Accounting Period", key: "ap", width: 16 },
    { header: "Voucher Date", key: "vd", width: 13 },
    { header: "Accounting Date", key: "ad", width: 15 },
    { header: "Receipt Date", key: "rd", width: 13 },
    { header: "Priority", key: "priority", width: 10 },
    { header: "Status", key: "status", width: 16 },
    { header: "Finance Status", key: "fstatus", width: 16 },
    { header: "Finance Status Date", key: "fdate", width: 18 },
    { header: "Created By", key: "createdby", width: 20 },
    { header: "Requestor", key: "requestor", width: 20 },
    { header: "Department", key: "dept", width: 16 },
    { header: "Employee", key: "employee", width: 20 },
    { header: "Employee ID", key: "empid", width: 13 },
    { header: "Vendor", key: "vendor", width: 26 },
    { header: "Customer Name", key: "cust", width: 20 },
    { header: "Customer ID", key: "custid", width: 14 },
    { header: "Currency", key: "ccy", width: 9 },
    { header: "Type of Payment", key: "topay", width: 16 },
    { header: "Kind of Payment", key: "kopay", width: 15 },
    { header: "Bank Account", key: "bank", width: 28 },
    { header: "Budget Number", key: "budget", width: 16 },
    { header: "Vendor Invoice #", key: "vinv", width: 16 },
    { header: "Receipt Number", key: "rnum", width: 15 },
    { header: "INSIGHT Reference", key: "insight", width: 18 },
    { header: "Cash Advance Reference", key: "caref", width: 22 },
    { header: "Cash Advance Taken", key: "cataken", width: 18 },
    { header: "Prepayment Amount", key: "prepay", width: 18 },
    { header: "Payment Request Reference", key: "prref", width: 24 },
    { header: "Amount", key: "amount", width: 14 },
    { header: "Routed", key: "routed", width: 9 },
    { header: "Payment Advice Sent", key: "advice", width: 20 },
    { header: "Was Returned", key: "wasret", width: 13 },
    { header: "Last Return Reason", key: "retreason", width: 34 },
    { header: "Last Returned By", key: "retby", width: 20 },
    { header: "Documents", key: "docs", width: 11 },
    { header: "Checked By", key: "st_checked", width: 20 },
    { header: "Checked Date", key: "dt_checked", width: 14 },
    { header: "Verified By", key: "st_verified", width: 20 },
    { header: "Verified Date", key: "dt_verified", width: 14 },
    { header: "PM / Budget Holder", key: "st_pm", width: 20 },
    { header: "PM Date", key: "dt_pm", width: 14 },
    { header: "HoOPS / Ops Mgr", key: "st_hoops", width: 20 },
    { header: "HoOPS Date", key: "dt_hoops", width: 14 },
    { header: "Entered By", key: "st_entered", width: 20 },
    { header: "Entered Date", key: "dt_entered", width: 14 },
    { header: "Country Rep", key: "st_country", width: 20 },
    { header: "Country Rep Date", key: "dt_country", width: 16 },
  ];

  for (const r of rows) {
    const stages: Record<string, any> = {};
    for (const s of r.invoice_stages ?? []) {
      stages[`st_${s.stage}`] = s.signer_name ?? "";
      stages[`dt_${s.stage}`] = s.signed_at ?? "";
    }

    s1.addRow({
      ref: r.finance_ref ?? "",
      refops: r.reference_ops ?? "",
      type: TYPES[r.type as InvoiceType].label,
      htype: r.gj_type ?? r.liq_type ?? r.cr_type ?? "",
      dor: r.date_of_request ?? "",
      ap: r.accounting_period ?? "",
      vd: r.voucher_date ?? "",
      ad: r.accounting_date ?? "",
      rd: r.receipt_date ?? "",
      priority: r.priority ?? "",
      status: r.state,
      fstatus: r.finance_status ?? "",
      fdate: r.finance_status_date ?? "",
      createdby: r.profiles?.full_name ?? "",
      requestor: r.requestors?.name ?? "",
      dept: r.requestors?.department ?? r.employees?.department ?? "",
      employee: r.employees?.name ?? "",
      empid: r.employees?.ext_id ?? "",
      vendor: r.vendors?.name ?? "",
      cust: r.customer_name ?? "",
      custid: r.customer_id ?? "",
      ccy: r.currency ?? "USD",
      topay: r.type_of_payment ?? "",
      kopay: r.kind_of_payment ?? "",
      bank: r.bank_accounts ? `${r.bank_accounts.title} - ${r.bank_accounts.number}` : "",
      budget: r.budget_number ?? "",
      vinv: r.vendor_invoice_number ?? "",
      rnum: r.receipt_number ?? "",
      insight: r.insight_reference ?? "",
      caref: r.cash_advance_reference ?? "",
      cataken: r.cash_advance_taken ?? "",
      prepay: r.prepayment_amount ?? "",
      prref: r.payment_request_reference ?? "",
      amount: invoiceTotal(r.type as InvoiceType, (r.invoice_lines ?? []) as Line[]),
      routed: r.state === "routed" ? "Yes" : "No",
      advice: r.payment_advice_sent_at ?? "",
      wasret: r.was_returned ? "Yes" : "No",
      retreason: r.last_return_reason ?? "",
      retby: r.last_returned_by ?? "",
      docs: (r.invoice_documents ?? []).length,
      ...stages,
    });
  }

  // --------------------------------------------------- sheet 2: POET Lines
  const s2 = wb.addWorksheet("POET Lines");
  s2.columns = [
    { header: "Finance Reference", key: "ref", width: 22 },
    { header: "Invoice Type", key: "type", width: 20 },
    { header: "Line", key: "line", width: 6 },
    { header: "Receipt Number", key: "rnum", width: 15 },
    { header: "Project", key: "project", width: 32 },
    { header: "Task", key: "task", width: 26 },
    { header: "Contract", key: "contract", width: 28 },
    { header: "Expenditure Org.", key: "eorg", width: 30 },
    { header: "Expenditure Type", key: "etype", width: 28 },
    { header: "Business Unit", key: "bu", width: 24 },
    { header: "Entity", key: "entity", width: 22 },
    { header: "Supplier", key: "supplier", width: 26 },
    { header: "Description", key: "description", width: 34 },
    { header: "Amount", key: "amount", width: 13 },
    { header: "Amount Debit", key: "debit", width: 13 },
    { header: "Amount Credit", key: "credit", width: 13 },
    { header: "POET Code", key: "code", width: 30 },
  ];

  const vendorNames = new Map<number, string>();
  for (const r of rows) if (r.vendors?.name && r.vendor_id) vendorNames.set(r.vendor_id, r.vendors.name);
  const { data: allVendors } = await supabase.from("vendors").select("id, name");
  for (const v of allVendors ?? []) vendorNames.set(v.id, v.name);

  for (const r of rows) {
    for (const l of (r.invoice_lines ?? []) as Line[]) {
      s2.addRow({
        ref: r.finance_ref ?? "",
        type: TYPES[r.type as InvoiceType].label,
        line: l.line_no,
        rnum: l.receipt_number ?? r.receipt_number ?? "",
        project: l.project ?? "",
        task: l.task ?? "",
        contract: l.contract ?? "",
        eorg: l.eorg ?? "",
        etype: l.etype ?? "",
        bu: l.bu ?? "",
        entity: l.entity ?? "",
        supplier: l.supplier_vendor_id ? vendorNames.get(l.supplier_vendor_id) ?? "" : "",
        description: l.description ?? "",
        amount: l.amount ?? "",
        debit: l.amount_debit ?? "",
        credit: l.amount_credit ?? "",
        code: poetCode(l),
      });
    }
  }

  for (const sheet of [s1, s2]) {
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  }

  const buffer = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);

  return new NextResponse(buffer as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="crs-invoices-${stamp}.xlsx"`,
    },
  });
}
