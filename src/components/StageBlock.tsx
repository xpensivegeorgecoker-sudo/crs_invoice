"use client";

import { useState } from "react";
import FileUpload from "./FileUpload";

export default function StageBlock({
  label, names, signed, signerName, signedAt, isTurn, canAct, pending,
  onSign, onReturn, onUploadSignature, signatureUrl, originatorLabel,
}: {
  label: string;
  names: string[];
  signed: boolean;
  signerName: string | null;
  signedAt: string | null;
  isTurn: boolean;
  canAct: boolean;
  pending: boolean;
  onSign: (name: string) => void;
  onReturn: (reason: string) => void;
  onUploadSignature: (formData: FormData) => Promise<{ ok: boolean; error?: string }>;
  signatureUrl: string | null;
  originatorLabel: string;
}) {
  const [name, setName] = useState("");
  const [showReturn, setShowReturn] = useState(false);
  const [reason, setReason] = useState("");

  const tone = signed
    ? "border-transparent bg-green-soft"
    : isTurn
      ? "border-accent shadow-[0_0_0_3px_var(--accent-soft)]"
      : "border-line bg-surface-2 opacity-50";

  return (
    <div className={`rounded-md border p-3.5 flex flex-col gap-2.5 ${tone}`}>
      <div className="flex items-center gap-2">
        <b className="text-[12px] uppercase tracking-[0.1em] flex-1">{label}</b>
        {signed && <span className="pill pill-appr">Signed</span>}
        {!signed && isTurn && <span className="pill pill-pend">Awaiting</span>}
      </div>

      {signed ? (
        <>
          <p className="font-serif italic text-[19px]">{signerName}</p>
          <p className="text-[11.5px] text-ink-3 num">{signedAt}</p>
          {signatureUrl && (
            <a
              href={signatureUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[12px] text-accent hover:underline"
            >
              Signature PDF
            </a>
          )}
        </>
      ) : !isTurn ? (
        <p className="text-[12px] text-ink-3">Awaiting earlier stages.</p>
      ) : !canAct ? (
        <p className="text-[12px] text-ink-3">
          This stage is with {label}. Your account cannot sign here.
        </p>
      ) : (
        <>
          <select className="input" value={name} onChange={(e) => setName(e.target.value)}>
            <option value="">Select your name</option>
            {names.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>

          {signatureUrl && (
            <a
              href={signatureUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[12px] text-accent hover:underline"
            >
              Signature PDF attached
            </a>
          )}

          {/* Optional, and deliberately does not block Submit (spec section 8). */}
          <FileUpload
            label={signatureUrl ? "Replace signature (PDF)" : "Add signature (PDF)"}
            accept="application/pdf"
            compact
            onUpload={onUploadSignature}
          />

          <div className="flex gap-2 flex-wrap no-print">
            <button
              className="btn"
              disabled={pending || !name}
              onClick={() => onSign(name)}
            >
              Submit to next level
            </button>
            <button
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => setShowReturn((s) => !s)}
            >
              Return to {originatorLabel}
            </button>
          </div>

          {showReturn && (
            <div className="flex flex-col gap-2">
              <textarea
                className="input"
                placeholder="What needs correcting? This is sent to the requestor."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <button
                className="btn btn-danger"
                disabled={pending || reason.trim().length < 3}
                onClick={() => onReturn(reason)}
              >
                Return with this comment
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
