"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addListRow, removeListRow, type ListTable } from "@/lib/actions";

type Field = {
  key: string;
  label: string;
  options?: { value: string; label: string }[];
};

export default function ListManager({
  title, table, rows, fields, canEdit, fixed, note,
}: {
  title: string;
  table: ListTable;
  rows: Record<string, any>[];
  fields: Field[];
  canEdit: boolean;
  fixed?: Record<string, unknown>;
  note?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    start(async () => {
      setError(null);
      const res = await addListRow(table, { ...draft, ...(fixed ?? {}) });
      if (res.ok) {
        setDraft({});
        router.refresh();
      } else setError(res.error);
    });
  };

  const remove = (id: number) => {
    start(async () => {
      setError(null);
      const res = await removeListRow(table, id);
      if (res.ok) router.refresh();
      else setError(res.error);
    });
  };

  const summarise = (r: Record<string, any>) =>
    fields.map((f) => r[f.key]).filter(Boolean).join(" · ");

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{title}</h2>
        <span className="text-[12px] text-ink-3">{rows.length}</span>
      </div>

      <div className="p-4 flex flex-col gap-3">
        {note && <p className="text-[11.5px] text-ink-3">{note}</p>}

        {rows.length === 0 ? (
          <p className="text-[12.5px] text-ink-3">Nothing on this list yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 max-h-64 overflow-y-auto">
            {rows.map((r) => (
              <li
                key={r.id}
                className="flex items-center gap-2 text-[12.5px] border-b border-line-2 pb-1.5 last:border-0"
              >
                <span className="flex-1 min-w-0 break-words">{summarise(r)}</span>
                {canEdit && (
                  <button
                    className="text-ink-3 hover:text-red text-base leading-none px-1"
                    title="Remove"
                    disabled={pending}
                    onClick={() => remove(r.id)}
                  >
                    ×
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEdit && (
          <div className="flex flex-col gap-2 pt-1">
            {fields.map((f) =>
              f.options ? (
                <select
                  key={f.key}
                  className="input"
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                >
                  <option value="">{f.label}</option>
                  {f.options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </select>
              ) : (
                <input
                  key={f.key}
                  className="input"
                  placeholder={f.label}
                  value={draft[f.key] ?? ""}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                />
              )
            )}

            {error && <p className="text-[12px] text-red">{error}</p>}

            <button className="btn btn-ghost" onClick={add} disabled={pending}>
              {pending ? "Saving..." : "Add"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
