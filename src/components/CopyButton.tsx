"use client";

import { useEffect, useRef, useState } from "react";
import { AlertCircle, Check, Copy } from "lucide-react";

let lastAnnounced = "";

function nextAnnouncement(base: "Copied" | "Copy failed"): string {
  const msg = base === lastAnnounced ? `${base}\u00A0` : base;
  lastAnnounced = msg;
  return msg;
}

interface CopyButtonProps {
  getText: () => string | Promise<string>;
  label: string;
  copiedLabel?: string;
  ariaLabel?: string;
  className?: string;
}

export function CopyButton({
  getText,
  label,
  copiedLabel = "Copied",
  ariaLabel,
  className = "",
}: CopyButtonProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    try {
      const text = (await getText()).trim();
      if (!text) {
        throw new Error("Nothing to copy");
      }
      await navigator.clipboard.writeText(text);
      setStatus("copied");
      setAnnouncement(nextAnnouncement("Copied"));
    } catch {
      setStatus("failed");
      setAnnouncement(nextAnnouncement("Copy failed"));
    }

    timerRef.current = setTimeout(() => {
      setStatus("idle");
      setAnnouncement("");
    }, 2000);
  };

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => void handleCopy()}
        aria-label={ariaLabel}
        data-copied={status === "copied" ? "" : undefined}
        data-failed={status === "failed" ? "" : undefined}
        className={`inline-flex min-h-[24px] min-w-[24px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 text-xs font-medium text-[var(--fg)] hover:border-[var(--accent)] ${className}`}
      >
        {status === "copied" ? (
          <>
            <Check
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--domain-projects)]"
            />
            <span>{copiedLabel}</span>
          </>
        ) : status === "failed" ? (
          <>
            <AlertCircle
              aria-hidden="true"
              className="h-3.5 w-3.5 text-[var(--danger)]"
            />
            <span className="text-[var(--danger)]">Copy failed</span>
          </>
        ) : (
          <>
            <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            <span>{label}</span>
          </>
        )}
      </button>

      <span
        role="status"
        className={`pointer-events-none absolute -top-7 right-0 whitespace-nowrap rounded border border-[var(--border)] bg-[var(--surface)] px-2 py-0.5 text-[11px] font-medium shadow-sm transition-opacity duration-150 motion-reduce:transition-none ${
          status === "failed"
            ? "border-[var(--danger)] text-[var(--danger)]"
            : "text-[var(--fg)]"
        } ${announcement ? "opacity-100" : "opacity-0"}`}
      >
        {announcement}
      </span>
    </span>
  );
}
