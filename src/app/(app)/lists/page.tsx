import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { TYPES, CAN_OPEN_FROM_LISTS, type InvoiceType } from "@/lib/invoice-config";
import { invoiceTotal, money, type Line } from "@/lib/totals";
import StatusPill from "@/components/StatusPill";
import ListManager from "@/components/ListManager";
import ExportControls from "@/components/ExportControls";
import AppUrlSetting from "@/components/AppUrlSetting";

export const dynamic = "force-dynamic";

export default async function ListsPage() {
  const user = await requireUser();
  const supabase = await createClient();

  const [
    settings, invoices, requestors, employees, vendors,
    procurement, banks, poet, approvers, recipients,
  ] = await Promise.all([
    supabase.from("app_settings").select("*").eq("id", 1).single(),
    supabase
      .from("invoices")
      .select("id, type, finance_ref, state, finance_status, customer_name, vendors(name), employees(name), invoice_lines(*)")
      .order("created_at", { ascending: false }),
    supabase.from("requestors").select("*").order("name"),
    supabase.from("employees").select("*").order("name"),
    supabase.from("vendors").select("*").order("name"),
    supabase.from("procurement_staff").select("*").order("name"),
    supabase.from("bank_accounts").select("*").order("title"),
    supabase.from("poet_values").select("*").order("value"),
    supabase.from("approvers").select("*").order("name"),
    supabase.from("routing_recipients").select("*").order("name"),
  ]);

  // Spec section 13: PM/Budget Holder and Country Rep see the list but cannot
  // open records from this screen.
  const canOpen =
    user.isAdmin || user.roles.some((r) => CAN_OPEN_FROM_LISTS.includes(r));

  const invRows = (invoices.data ?? []) as unknown as Record<string, any>[];

  const poetByKey: Record<string, { id: number; value: string }[]> = {};
  for (const row of poet.data ?? []) (poetByKey[row.list_key] ??= []).push(row);

  const poetLabels: Record<string, string> = {
    project: "Project", task: "Task", contract: "Contract",
    eorg: "Expenditure Org.", etype: "Expenditure Type",
    bu: "Business Unit", entity: "Entity",
  };

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow">Administration</p>
        <h1 className="text-2xl mt-1.5">Manage lists</h1>
        <p className="text-ink-3 mt-1.5 max-w-[62ch] text-[13.5px]">
          Every dropdown in the app reads from these lists. Changes apply to new
          invoices immediately.
          {!user.isAdmin && " Your account can view them but not edit them."}
        </p>
      </div>

      <AppUrlSetting url={settings.data?.app_url ?? ""} canEdit={user.isAdmin} />

      <section className="panel mb-5">
        <div className="panel-head">
          <h2>Invoices</h2>
          <span className="text-[12px] text-ink-3">{invRows.length} total</span>
        </div>
        <div className="p-4 border-b border-line-2">
          <ExportControls />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead>
              <tr>
                {["Invoice number", "Type", "Vendor / Employee", "Amount", "Status", ""].map((h, i) => (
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
              {invRows.length === 0 && (
                <tr>
                  <td colSpan={6} className="text-center text-ink-3 py-8 text-[13px]">
                    No invoices yet.
                  </td>
                </tr>
              )}
              {invRows.map((r) => (
                <tr key={r.id} className="hover:bg-surface-2">
                  <td className="px-2.5 py-2 border-b border-line-2 num">{r.finance_ref ?? "—"}</td>
                  <td className="px-2.5 py-2 border-b border-line-2">
                    {TYPES[r.type as InvoiceType].shortLabel}
                  </td>
                  <td className="px-2.5 py-2 border-b border-line-2">
                    {r.vendors?.name ?? r.employees?.name ?? r.customer_name ?? "—"}
                  </td>
                  <td className="px-2.5 py-2 border-b border-line-2 num text-right">
                    {money(invoiceTotal(r.type as InvoiceType, (r.invoice_lines ?? []) as Line[]))}
                  </td>
                  <td className="px-2.5 py-2 border-b border-line-2">
                    <StatusPill state={r.state} financeStatus={r.finance_status} />
                  </td>
                  <td className="px-2.5 py-2 border-b border-line-2 text-right">
                    {canOpen ? (
                      <Link href={`/invoices/${r.id}`} className="btn btn-ghost text-[12px] py-1 px-2.5">
                        Open
                      </Link>
                    ) : (
                      <span className="text-[12px] text-ink-3">Restricted</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="grid gap-5 grid-cols-[repeat(auto-fit,minmax(340px,1fr))]">
        <ListManager
          title="Requestors" table="requestors" canEdit={user.isAdmin}
          rows={requestors.data ?? []}
          fields={[
            { key: "ext_id", label: "ID" }, { key: "name", label: "Name" },
            { key: "email", label: "Email" }, { key: "department", label: "Department" },
          ]}
        />
        <ListManager
          title="Employees" table="employees" canEdit={user.isAdmin}
          rows={employees.data ?? []}
          fields={[
            { key: "ext_id", label: "ID" }, { key: "name", label: "Name" },
            { key: "department", label: "Department" }, { key: "email", label: "Email" },
          ]}
        />
        <ListManager
          title="Vendors" table="vendors" canEdit={user.isAdmin}
          rows={vendors.data ?? []}
          fields={[
            { key: "ext_id", label: "ID" }, { key: "name", label: "Name" }, { key: "email", label: "Email" },
          ]}
        />
        <ListManager
          title="Procurement staff" table="procurement_staff" canEdit={user.isAdmin}
          rows={procurement.data ?? []}
          fields={[
            { key: "name", label: "Name" }, { key: "department", label: "Department" },
            { key: "email", label: "Email" },
          ]}
        />
        <ListManager
          title="Bank accounts (entity)" table="bank_accounts" canEdit={user.isAdmin}
          rows={banks.data ?? []}
          fields={[{ key: "title", label: "Account title" }, { key: "number", label: "Account number" }]}
        />
        <ListManager
          title="Final routing recipients" table="routing_recipients" canEdit={user.isAdmin}
          rows={recipients.data ?? []}
          fields={[{ key: "name", label: "Name" }, { key: "email", label: "Email" }]}
        />
        <ListManager
          title="Approvers by stage" table="approvers" canEdit={user.isAdmin}
          rows={approvers.data ?? []}
          fields={[
            {
              key: "stage", label: "Stage",
              options: [
                { value: "checked", label: "Checked By" },
                { value: "verified", label: "Verified By" },
                { value: "pm", label: "PM / Budget Holder" },
                { value: "hoops", label: "HoOPS / Ops Mgr" },
                { value: "country", label: "Country Rep" },
              ],
            },
            { key: "name", label: "Name" },
            { key: "email", label: "Email" },
          ]}
          note="Adding an email for a name already on a stage updates it instead of creating a duplicate."
        />

        {Object.entries(poetLabels).map(([key, label]) => (
          <ListManager
            key={key}
            title={`POET — ${label}`}
            table="poet_values"
            canEdit={user.isAdmin}
            rows={poetByKey[key] ?? []}
            fields={[{ key: "value", label: `${label} (CODE Description)` }]}
            fixed={{ list_key: key }}
            note="Exports use the leading code token before the first space."
          />
        ))}
      </div>
    </>
  );
}
