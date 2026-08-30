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
  vendors: { name: string } | null;
  employees: { name: string } | null;
  customer_name: string | null;
  invoice_lines: Line[];
};

export default async function DashboardPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("invoices")
    .select(
      "id, type, finance_ref, state, finance_status, customer_name, vendors(name), employees(name), invoice_lines(*)"
    )
    .order("created_at", { ascending: false });

  const rows = (data ?? []) as unknown as Row[];
  const totalOf = (r: Row) => invoiceTotal(r.type, r.invoice_lines ?? []);

  // Spec section 11: only invoices Finance has given a status count in the
  // Approved / Pending / Paid buckets.
  const bucket = (status: string) => rows.filter((r) => r.finance_status === status);
  const sum = (list: Row[]) => list.reduce((t, r) => t + totalOf(r), 0);

  const cards = [
    { key: "all", label: "Total invoices created", list: rows, tone: "" },
    { key: "approved", label: "Approved", list: bucket("approved"), tone: "bg-green" },
    { key: "pending", label: "Pending payment", list: bucket("pending_payment"), tone: "bg-amber" },
    { key: "paid", label: "Paid", list: bucket("paid"), tone: "bg-accent" },
  ];

  const atFinance = rows.filter((r) => r.state === "routed");

  const counterparty = (r: Row) =>
    r.vendors?.name ?? r.employees?.name ?? r.customer_name ?? "—";

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow">Overview</p>
        <h1 className="text-2xl mt-1.5">Dashboard</h1>
        <p className="text-ink-3 mt-1.5 max-w-[62ch] text-[13.5px]">
          Totals count an invoice once Finance has set its status. Everything still
          moving through approvals appears under At Finance only after the chain completes.
        </p>
      </div>

      <div className="grid gap-3.5 mb-6 grid-cols-[repeat(auto-fit,minmax(210px,1fr))]">
        {cards.map((c) => (
          <div key={c.key} className="panel p-4 relative">
            <span
              className={`absolute left-0 top-0 bottom-0 w-[3px] ${c.tone || "bg-ink-3"}`}
              aria-hidden="true"
            />
            <h3 className="text-[11px] uppercase tracking-[0.12em] text-ink-3 font-sans font-semibold">
              {c.label}
            </h3>
            <div className="num text-[26px] mt-2 tracking-tight">{money(sum(c.list))}</div>
            <div className="text-ink-3 text-[12px] mt-0.5">
              {c.list.length} {c.list.length === 1 ? "invoice" : "invoices"}
            </div>
          </div>
        ))}
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>At Finance</h2>
          <span className="text-[12px] text-ink-3">{atFinance.length} fully approved</span>
        </div>

        {atFinance.length === 0 ? (
          <p className="text-center text-ink-3 py-8 text-[13px]">
            Nothing has completed its approval chain yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr>
                  {["Reference", "Type", "Vendor / Employee", "Amount", "Status", ""].map((h, i) => (
                    <th
                      key={h + i}
                      className={`text-left text-[10px] uppercase tracking-[0.1em] text-ink-3 font-semibold px-2.5 py-2.5 border-b border-line bg-surface-2 whitespace-nowrap ${
                        h === "Amount" ? "text-right" : ""
                      }`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {atFinance.map((r) => (
                  <tr key={r.id} className="hover:bg-surface-2">
                    <td className="px-2.5 py-2 border-b border-line-2 num">
                      {r.finance_ref ?? "—"}
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2">{TYPES[r.type].shortLabel}</td>
                    <td className="px-2.5 py-2 border-b border-line-2">{counterparty(r)}</td>
                    <td className="px-2.5 py-2 border-b border-line-2 num text-right">
                      {money(totalOf(r))}
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2">
                      <StatusPill state={r.state} financeStatus={r.finance_status} />
                    </td>
                    <td className="px-2.5 py-2 border-b border-line-2 text-right">
                      <Link href={`/invoices/${r.id}`} className="btn btn-ghost text-[12px] py-1 px-2.5">
                        Open
                      </Link>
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
