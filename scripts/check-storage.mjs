/**
 * Round-trips a file through both buckets: upload -> signed URL -> fetch ->
 * delete. Verifies storage is reachable and that private objects are only
 * readable through a signed link.
 *
 *   node scripts/check-storage.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";

for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const db = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

// A real 1x1 PNG, so the signatures bucket's MIME restriction is tested.
const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

let failures = 0;
const check = (label, ok, detail = "") => {
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? ` - ${detail}` : ""}`);
  if (!ok) failures++;
};

for (const [bucket, name, body, type] of [
  ["invoice-documents", `_selftest/${Date.now()}-note.txt`, Buffer.from("supporting document"), "text/plain"],
  ["signatures", `_selftest/${Date.now()}-sig.png`, png, "image/png"],
]) {
  console.log(`\n${bucket}`);

  const up = await db.storage.from(bucket).upload(name, body, { contentType: type });
  check("upload", !up.error, up.error?.message);
  if (up.error) continue;

  // A private object must not be readable from its public URL.
  const pub = `${url}/storage/v1/object/public/${bucket}/${name}`;
  const anon = await fetch(pub);
  check("public URL blocked", !anon.ok, `HTTP ${anon.status}`);

  const signed = await db.storage.from(bucket).createSignedUrl(name, 60);
  check("signed URL minted", !!signed.data?.signedUrl, signed.error?.message);

  if (signed.data?.signedUrl) {
    const res = await fetch(signed.data.signedUrl);
    const buf = Buffer.from(await res.arrayBuffer());
    check("signed URL downloads", res.ok, `HTTP ${res.status}`);
    check("content matches", buf.equals(body), `${buf.length} bytes`);
  }

  const del = await db.storage.from(bucket).remove([name]);
  check("cleanup", !del.error, del.error?.message);
}

// The signatures bucket should refuse anything that is not an image.
console.log("\nsignatures MIME restriction");
for (const [type, body, name] of [
  ["text/plain", Buffer.from("not an image"), "bad.txt"],
  ["application/pdf", Buffer.from("%PDF-1.4\n%%EOF\n"), "bad.pdf"],
]) {
  const bad = await db.storage
    .from("signatures")
    .upload(`_selftest/${Date.now()}-${name}`, body, { contentType: type });
  check(`${type} rejected`, !!bad.error, bad.error?.message ?? "upload unexpectedly succeeded");
}

console.log(`\n${failures === 0 ? "all checks passed" : `${failures} check(s) failed`}`);
process.exit(failures === 0 ? 0 : 1);
