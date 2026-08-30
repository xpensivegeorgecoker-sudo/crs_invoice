import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { TYPES, type InvoiceType } from "@/lib/invoice-config";
import { invoiceTotal, money, type Line } from "@/lib/totals";
import StatusPill from "@/components/StatusPill";

export const dynamic = "force-dynamic";

type Row = {
  id: string;
  type: InvoiceType;
  finance_ref: string | null;
  state: string;
  finance_status: string | null;
  customer_name: string | null;
  created_at: string;
  vendors: { name: string } | null;
  employees: { name: string } | null;
  profiles: { full_name: string } | null;
  invoice_lines: Line[];
};

export default async function AllInvoicesPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("invoices")
    .select(
      "id, type, finance_ref, state, finance_status, customer_name, created_at, vendors(name), employees(name), profiles!invoices_created_by_fkey(full_name), invoice_lines(*)"
    )
    .order("created_at", { ascending: false });

  const rows = (data ?? []) as unknown as Row[];

  return (
    <>
      <div className="mb-6 flex items-end gap-4 flex-wrap">
        <div className="flex-1 min-w-[240px]">
          <p className="eyebrow">Register</p>
          <h1 className="text-2xl mt-1.5">All invoices</h1>
        </div>
        <Link href="/invoices/new" className="btn">
          New invoice
        </Link>
      </div>

      <section className="panel">
        {rows.length === 0 ? (
          <p className="text-center text-ink-3 py-10 text-[13px]">
            No invoices yet. Start one from <Link href="/invoices/new" className="text-accent underline">New invoice</Link>.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr>
                  {["Invoice number", "Type", "Vendor / Employee", "Created by", "Amount", "Status"].map(
                    (h) => (
                      <th
                        key={h}
                        className={`text-left text-[10px] uppercase tracking-[0.1em] text-ink-3 font-semibold px-2.5 py-2.5 border-b border-line bg-surface-2 whitespace-nowrap ${
                          h === "Amount" ? "text-right" : ""
                        }`}
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <td className="px-2.5 py-2 border-b border-line-2">
                      <Link href={`/invoices/${r.id}`} className="num text-accent hover:underline">
                        {r.finance_ref ?? "(unnumbered draft)"}
                      </Link>
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2">{TYPES[r.type].shortLabel}</td>
                    <td className="px-2.5 py-2 border-b border-line-2">
                      {r.vendors?.name ?? r.employees?.name ?? r.customer_name ?? "—"}
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2">{r.profiles?.full_name ?? "—"}</td>
                    <td className="px-2.5 py-2 border-b border-line-2 num text-right">
                      {money(invoiceTotal(r.type, r.invoice_lines ?? []))}
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2">
                      <StatusPill state={r.state} financeStatus={r.finance_status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
