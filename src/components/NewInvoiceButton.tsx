"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createInvoice } from "@/lib/actions";
import type { InvoiceType } from "@/lib/invoice-config";

export default function NewInvoiceButton({ type, label }: { type: InvoiceType; label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      {error && <p className="text-[12px] text-red">{error}</p>}
      <button
        className="btn w-full"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setError(null);
            const res = await createInvoice(type);
            if (res.ok && res.id) router.push(`/invoices/${res.id}`);
            else if (!res.ok) setError(res.error);
          })
        }
      >
        {pending ? "Creating..." : `Start ${label}`}
      </button>
    </>
  );
}
