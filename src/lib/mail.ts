import { Resend } from "resend";
import { createAdminClient } from "./supabase/server";

/**
 * Real transactional email (spec section 17) replacing the prototype's
 * mailto: links. Every send is written to email_outbox first, so there is a
 * record even when delivery fails or no API key is configured yet.
 */

type SendArgs = {
  invoiceId?: string | null;
  to: string[];
  subject: string;
  body: string;
  kind: "stage_notify" | "return" | "routed" | "payment_advice";
};

export async function sendMail({ invoiceId, to, subject, body, kind }: SendArgs) {
  const recipients = [...new Set(to.filter((e) => !!e && e.includes("@")))];
  const db = createAdminClient();

  const { data: row } = await db
    .from("email_outbox")
    .insert({ invoice_id: invoiceId ?? null, to_addresses: recipients, subject, body, kind })
    .select("id")
    .single();

  if (recipients.length === 0) {
    await db.from("email_outbox").update({ error: "No recipient with an email on file" }).eq("id", row?.id);
    return { ok: false as const, error: "No recipient with an email on file" };
  }

  const key = process.env.RESEND_API_KEY;
  if (!key) {
    await db.from("email_outbox").update({ error: "RESEND_API_KEY not configured" }).eq("id", row?.id);
    return { ok: false as const, error: "Email is not configured yet (RESEND_API_KEY missing)" };
  }

  try {
    const resend = new Resend(key);
    await resend.emails.send({
      from: process.env.MAIL_FROM || "CRS Invoice Automation <onboarding@resend.dev>",
      to: recipients,
      subject,
      text: body,
    });
    await db.from("email_outbox").update({ sent_at: new Date().toISOString() }).eq("id", row?.id);
    return { ok: true as const };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Send failed";
    await db.from("email_outbox").update({ error }).eq("id", row?.id);
    return { ok: false as const, error };
  }
}

/** Every notification carries a link back to the invoice (spec section 13). */
export function invoiceLink(appUrl: string, invoiceId: string) {
  const base = (appUrl || process.env.NEXT_PUBLIC_APP_URL || "").replace(/\/$/, "");
  return base ? `${base}/invoices/${invoiceId}` : `(set the app URL under Manage Lists)`;
}
