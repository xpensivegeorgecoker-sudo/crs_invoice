import "server-only";
import { createAdminClient } from "./supabase/server";

/**
 * Both buckets are private. Nothing is ever served from a public URL - the
 * server mints a short-lived signed link when a page renders, so an attachment
 * can only be reached by someone who was allowed to load the invoice.
 */
export const DOCS_BUCKET = "invoice-documents";
export const SIG_BUCKET = "signatures";

/** How long a download link stays valid, in seconds. */
const LINK_TTL = 60 * 60;

export async function signedUrl(bucket: string, path: string | null): Promise<string | null> {
  if (!path) return null;
  const db = createAdminClient();
  const { data, error } = await db.storage.from(bucket).createSignedUrl(path, LINK_TTL);
  return error ? null : (data?.signedUrl ?? null);
}

/** Sign many paths from one bucket at once; returns a path -> url map. */
export async function signedUrls(
  bucket: string,
  paths: (string | null)[]
): Promise<Record<string, string>> {
  const wanted = paths.filter((p): p is string => !!p);
  if (wanted.length === 0) return {};

  const db = createAdminClient();
  const { data, error } = await db.storage.from(bucket).createSignedUrls(wanted, LINK_TTL);
  if (error || !data) return {};

  const out: Record<string, string> = {};
  for (const row of data) {
    if (row.path && row.signedUrl) out[row.path] = row.signedUrl;
  }
  return out;
}

export function humanSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
