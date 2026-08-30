"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

/**
 * Small upload control shared by the documents panel and the signature blocks.
 * Posts a FormData to the server action it is given; the server validates the
 * file and decides whether this person is allowed to attach it.
 */
export default function FileUpload({
  label,
  accept,
  onUpload,
  compact,
}: {
  label: string;
  accept?: string;
  onUpload: (formData: FormData) => Promise<{ ok: boolean; error?: string }>;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState<string | null>(null);

  const submit = (file: File) => {
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.append("file", file);
      const res = await onUpload(fd);
      if (input.current) input.current.value = "";
      setName(null);
      if (res.ok) router.refresh();
      else setError(res.error ?? "Upload failed.");
    });
  };

  return (
    <div className="flex flex-col gap-1.5 no-print">
      <div className="flex items-center gap-2 flex-wrap">
        <input
          ref={input}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setName(file.name);
            submit(file);
          }}
        />
        <button
          type="button"
          className={`btn btn-ghost ${compact ? "text-[12px] py-1 px-2.5" : ""}`}
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {pending ? `Uploading${name ? ` ${name}` : ""}…` : label}
        </button>
      </div>
      {error && <p className="text-[12px] text-red">{error}</p>}
    </div>
  );
}
