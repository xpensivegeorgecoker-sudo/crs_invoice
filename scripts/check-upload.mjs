/**
 * Reproduces exactly what uploadDocument() writes, against the real database,
 * for both document kinds. Confirms supporting documents work regardless of
 * migration 0003, and reports clearly whether advice documents are ready.
 *
 *   node scripts/check-upload.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const { data: inv } = await db.from("invoices").select("id, finance_ref").limit(1).single();
const { data: me } = await db.from("profiles").select("id").limit(1).single();
if (!inv) throw new Error("No invoice to test against - run scripts/seed-demo.mjs first.");

console.log(`testing against ${inv.finance_ref}\n`);

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` - ${detail}` : ""}`);
  if (!ok) failures++;
};

for (const kind of ["support", "advice"]) {
  console.log(`${kind} document`);

  const body = Buffer.from(`test ${kind} document`);
  const path = `${inv.id}/${kind}/_selftest-${Date.now()}.txt`;

  const up = await db.storage.from("invoice-documents").upload(path, body, { contentType: "text/plain" });
  check("stored", !up.error, up.error?.message);
  if (up.error) continue;

  // Mirrors the action: 'kind' is only written for advice documents.
  const row = {
    invoice_id: inv.id,
    file_name: `_selftest-${kind}.txt`,
    storage_path: path,
    size_bytes: body.length,
    content_type: "text/plain",
    uploaded_by: me?.id ?? null,
  };
  if (kind === "advice") row.kind = "advice";

  const ins = await db.from("invoice_documents").insert(row).select("id").single();

  if (ins.error && kind === "advice" && /kind/i.test(ins.error.message)) {
    check("recorded", false, "migration 0003 not applied yet - run it in the SQL editor");
  } else {
    check("recorded", !ins.error, ins.error?.message);
  }

  if (ins.data) await db.from("invoice_documents").delete().eq("id", ins.data.id);
  await db.storage.from("invoice-documents").remove([path]);
  console.log("");
}

console.log(failures === 0 ? "both kinds upload correctly" : `${failures} check(s) failed`);
process.exit(failures === 0 ? 0 : 1);
