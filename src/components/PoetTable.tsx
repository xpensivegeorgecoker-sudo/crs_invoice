"use client";

import type { PoetColumn, TypeConfig } from "@/lib/invoice-config";
import { money, type Line } from "@/lib/totals";

export default function PoetTable({
  columns, lines, setLines, editable, poet, vendors, receiptNumber, totals, config,
}: {
  columns: PoetColumn[];
  lines: Line[];
  setLines: (l: Line[]) => void;
  editable: boolean;
  poet: Record<string, string[]>;
  vendors: { id: number; name: string }[];
  receiptNumber: string;
  totals: { amount: number; debit: number; credit: number; balanced: boolean };
  config: TypeConfig;
}) {
  const update = (i: number, key: string, value: unknown) => {
    const next = lines.map((l, idx) => (idx === i ? { ...l, [key]: value } : l));
    setLines(next);
  };

  const fieldFor = (col: PoetColumn): keyof Line => {
    switch (col.key) {
      case "amount": return "amount";
      case "debit": return "amount_debit";
      case "credit": return "amount_credit";
      case "supplier": return "supplier_vendor_id";
      case "receipt_number": return "receipt_number";
      default: return col.key as keyof Line;
    }
  };

  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-[13px] border-collapse">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  className={`text-left text-[10px] uppercase tracking-[0.1em] text-ink-3 font-semibold px-2.5 py-2.5 border-b border-line bg-surface-2 whitespace-nowrap ${
                    c.kind === "number" ? "text-right" : ""
                  }`}
                >
                  {c.label}
                </th>
              ))}
              {editable && <th className="border-b border-line bg-surface-2 w-10" />}
            </tr>
          </thead>

          <tbody>
            {lines.map((line, i) => (
              <tr key={i}>
                {columns.map((col) => {
                  const key = fieldFor(col);
                  const value = (line[key] ?? "") as string | number;

                  if (col.key === "receipt_number") {
                    return (
                      <td key={col.key} className="px-2.5 py-2 border-b border-line-2 num text-ink-3">
                        {receiptNumber || "—"}
                      </td>
                    );
                  }

                  if (col.kind === "number") {
                    return (
                      <td key={col.key} className="px-2.5 py-2 border-b border-line-2">
                        <input
                          className="input num text-right min-w-[96px]"
                          type="number"
                          step="0.01"
                          value={value}
                          disabled={!editable}
                          onChange={(e) => update(i, key, e.target.value)}
                        />
                      </td>
                    );
                  }

                  if (col.kind === "text") {
                    return (
                      <td key={col.key} className="px-2.5 py-2 border-b border-line-2">
                        <input
                          className="input min-w-[140px]"
                          value={value}
                          disabled={!editable}
                          onChange={(e) => update(i, key, e.target.value)}
                        />
                      </td>
                    );
                  }

                  const options = col.vendors
                    ? vendors.map((v) => ({ value: v.id, label: v.name }))
                    : (poet[col.list ?? ""] ?? []).map((v) => ({ value: v, label: v }));

                  return (
                    <td key={col.key} className="px-2.5 py-2 border-b border-line-2">
                      <select
                        className="input min-w-[150px]"
                        value={value}
                        disabled={!editable}
                        onChange={(e) => update(i, key, e.target.value)}
                      >
                        <option value="">—</option>
                        {options.map((o) => (
                          <option key={o.value} value={o.value}>{o.label}</option>
                        ))}
                      </select>
                    </td>
                  );
                })}

                {editable && (
                  <td className="px-2.5 py-2 border-b border-line-2 text-right">
                    <button
                      className="text-ink-3 hover:text-red text-lg leading-none px-1"
                      title="Remove row"
                      onClick={() => setLines(lines.filter((_, idx) => idx !== i))}
                      disabled={lines.length === 1}
                    >
                      ×
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>

          <tfoot>
            <tr>
              {columns.map((c, idx) => {
                const isFirst = idx === 0;
                if (c.key === "amount")
                  return (
                    <td key={c.key} className="px-2.5 py-2.5 num text-right font-semibold bg-surface-2 border-t border-line">
                      {money(totals.amount)}
                    </td>
                  );
                if (c.key === "debit")
                  return (
                    <td key={c.key} className="px-2.5 py-2.5 num text-right font-semibold bg-surface-2 border-t border-line">
                      {money(totals.debit)}
                    </td>
                  );
                if (c.key === "credit")
                  return (
                    <td key={c.key} className="px-2.5 py-2.5 num text-right font-semibold bg-surface-2 border-t border-line">
                      {money(totals.credit)}
                    </td>
                  );
                return (
                  <td key={c.key} className="px-2.5 py-2.5 bg-surface-2 border-t border-line text-[11px] uppercase tracking-[0.1em] text-ink-3 font-semibold">
                    {isFirst ? (config.totalField === "amount" ? "Total payment requested" : "Totals") : ""}
                  </td>
                );
              })}
              {editable && <td className="bg-surface-2 border-t border-line" />}
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="px-4 py-3 flex items-center gap-3 flex-wrap">
        {editable && (
          <button
            className="btn btn-ghost"
            onClick={() => setLines([...lines, { line_no: lines.length + 1 }])}
          >
            + Add POET row
          </button>
        )}

        {config.balanced && (
          <span className={`pill ${totals.balanced ? "pill-appr" : "pill-ret"}`}>
            {totals.balanced ? "Balanced" : "Not balanced"}
          </span>
        )}
      </div>
    </>
  );
}
