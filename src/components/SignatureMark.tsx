/**
 * Renders an attached signature image inline, so it appears on the voucher and
 * on the printed copy rather than sitting behind a download link.
 *
 * Uses a plain <img>: the source is a short-lived signed Supabase URL, which
 * next/image would need remote-pattern configuration for and would try to
 * cache past the link's expiry.
 */
export default function SignatureMark({
  url,
  name,
}: {
  url: string | null;
  name?: string | null;
}) {
  if (!url) return null;

  return (
    <span className="inline-flex flex-col gap-1">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={name ? `Signature of ${name}` : "Signature"}
        className="h-12 w-auto max-w-[180px] object-contain self-start mix-blend-multiply dark:mix-blend-screen dark:invert"
      />
    </span>
  );
}
