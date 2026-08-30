import { TYPE_LIST } from "@/lib/invoice-config";
import NewInvoiceButton from "@/components/NewInvoiceButton";

export default function NewInvoicePage() {
  const blurb: Record<string, string> = {
    payment_request: "Standard vendor payment. Routes through Checked By, Verified By, Budget Holder, HoOPS and the Country Representative.",
    cash_advance: "Advance issued to a CRS employee. Verified By, then the Country Representative.",
    general_journal: "Internal accounting entry with no vendor or employee. Debits and credits must balance.",
    liquidation: "Liquidate or reimburse a prior cash advance.",
    cash_receipt: "Money received from an employee, vendor, donor or beneficiary.",
  };

  return (
    <>
      <div className="mb-6">
        <p className="eyebrow">Create</p>
        <h1 className="text-2xl mt-1.5">New invoice</h1>
        <p className="text-ink-3 mt-1.5 max-w-[62ch] text-[13.5px]">
          Choose the type. The reference number is assigned as soon as the record
          is created, using the current fiscal month.
        </p>
      </div>

      <div className="grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
        {TYPE_LIST.map((t) => (
          <div key={t.type} className="panel p-4 flex flex-col gap-3">
            <div className="flex-1">
              <h2 className="text-[15px]">{t.label}</h2>
              <p className="text-[12.5px] text-ink-3 mt-1.5 leading-relaxed">{blurb[t.type]}</p>
              <p className="text-[11px] text-ink-3 mt-3">
                <span className="eyebrow">Chain</span>
                <br />
                <span className="text-ink-2">
                  {t.originatorLabel} → {t.stages.map((s) => s.label).join(" → ")} → Finance
                </span>
              </p>
            </div>
            <NewInvoiceButton type={t.type} label={t.label} />
          </div>
        ))}
      </div>
    </>
  );
}
