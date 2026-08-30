"use client";

import { useState } from "react";
import { TYPE_LIST } from "@/lib/invoice-config";

/** Spec section 10: filter by creation date range and invoice type, then export. */
export default function ExportControls() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [type, setType] = useState("all");

  const href = `/api/export?${new URLSearchParams({
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    type,
  }).toString()}`;

  return (
    <div className="flex items-end gap-3 flex-wrap">
      <div className="field">
        <label htmlFor="from">From date</label>
        <input id="from" type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="to">To date</label>
        <input id="to" type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="etype">Invoice type</label>
        <select id="etype" className="input" value={type} onChange={(e) => setType(e.target.value)}>
          <option value="all">All types</option>
          {TYPE_LIST.map((t) => (
            <option key={t.type} value={t.type}>{t.label}</option>
          ))}
        </select>
      </div>
      <a className="btn" href={href}>Download all invoices</a>
    </div>
  );
}
