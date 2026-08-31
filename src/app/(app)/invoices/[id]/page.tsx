import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import InvoiceEditor from "@/components/InvoiceEditor";
import type { InvoiceType } from "@/lib/invoice-config";
import { DOCS_BUCKET, SIG_BUCKET, signedUrls } from "@/lib/storage";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const supabase = await createClient();

  const [inv, lines, stages, logRows, docs, requestors, employees, vendors, banks, poet, approvers] =
    await Promise.all([
      supabase.from("invoices").select("*").eq("id", id).single(),
      supabase.from("invoice_lines").select("*").eq("invoice_id", id).order("line_no"),
      supabase.from("invoice_stages").select("*").eq("invoice_id", id).order("stage_order"),
      supabase.from("invoice_log").select("*").eq("invoice_id", id).order("at", { ascending: false }),
      supabase.from("invoice_documents").select("*").eq("invoice_id", id),
      supabase.from("requestors").select("*").eq("active", true).order("name"),
      supabase.from("employees").select("*").eq("active", true).order("name"),
      supabase.from("vendors").select("*").eq("active", true).order("name"),
      supabase.from("bank_accounts").select("*").eq("active", true).order("title"),
      supabase.from("poet_values").select("*").eq("active", true).order("value"),
      supabase.from("approvers").select("*").eq("active", true).order("name"),
    ]);

  if (inv.error || !inv.data) notFound();

  const poetLists: Record<string, string[]> = {};
  for (const row of poet.data ?? []) {
    (poetLists[row.list_key] ??= []).push(row.value);
  }

  // Short-lived download links, minted per render (spec section 9: every stage
  // in the chain can see the attachments, not just whoever uploaded them).
  const [docUrls, sigUrls] = await Promise.all([
    signedUrls(DOCS_BUCKET, (docs.data ?? []).map((d) => d.storage_path)),
    signedUrls(SIG_BUCKET, (stages.data ?? []).map((s) => s.signature_path)),
  ]);

  return (
    <InvoiceEditor
      user={{ id: user.id, fullName: user.fullName, roles: user.roles, isAdmin: user.isAdmin }}
      invoice={inv.data}
      type={inv.data.type as InvoiceType}
      lines={lines.data ?? []}
      stages={stages.data ?? []}
      log={logRows.data ?? []}
      documents={(docs.data ?? [])
        .filter((d) => d.kind !== "advice")
        .map((d) => ({ ...d, url: docUrls[d.storage_path] ?? null }))}
      adviceDocuments={(docs.data ?? [])
        .filter((d) => d.kind === "advice")
        .map((d) => ({ ...d, url: docUrls[d.storage_path] ?? null }))}
      signatureUrls={sigUrls}
      master={{
        requestors: requestors.data ?? [],
        employees: employees.data ?? [],
        vendors: vendors.data ?? [],
        bankAccounts: banks.data ?? [],
        poet: poetLists,
        approvers: approvers.data ?? [],
      }}
    />
  );
}
