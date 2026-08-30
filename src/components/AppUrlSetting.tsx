"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveAppUrl } from "@/lib/actions";

/** Spec section 13: this URL is included in every notification email. */
export default function AppUrlSetting({ url, canEdit }: { url: string; canEdit: boolean }) {
  const router = useRouter();
  const [value, setValue] = useState(url);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <section className="panel mb-5">
      <div className="panel-head">
        <h2>App settings</h2>
      </div>
      <div className="p-4 flex items-end gap-3 flex-wrap">
        <div className="field flex-1 min-w-[260px]">
          <label htmlFor="appurl">Public app URL</label>
          <input
            id="appurl"
            className="input"
            placeholder="https://crs-invoice.vercel.app"
            value={value}
            disabled={!canEdit}
            onChange={(e) => setValue(e.target.value)}
          />
        </div>
        {canEdit && (
          <button
            className="btn"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await saveAppUrl(value);
                setMsg(res.ok ? "Saved." : res.error);
                if (res.ok) router.refresh();
              })
            }
          >
            {pending ? "Saving..." : "Save"}
          </button>
        )}
        {msg && <span className="text-[12px] text-ink-3">{msg}</span>}
      </div>
      <p className="px-4 pb-4 text-[11.5px] text-ink-3">
        Notification and return-for-correction emails link back to this address.
      </p>
    </section>
  );
}
