import { AlertTriangle, Check, HelpCircle, X } from "lucide-react";
import type { BandLevel, ItemStatus } from "../types";

export function ItemStatusLabel({
  status,
  className = "",
}: {
  status: ItemStatus;
  className?: string;
}) {
  if (status === "correct") {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium text-pass-ink ${className}`}
      >
        <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Correct
      </span>
    );
  }
  if (status === "not_sure") {
    return (
      <span
        className={`inline-flex items-center gap-1 font-medium text-warn-ink ${className}`}
      >
        <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        Not sure
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 font-medium text-err-ink ${className}`}
    >
      <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      Error
    </span>
  );
}

export function BandStatusLabel({
  band,
  className = "",
}: {
  band: BandLevel;
  className?: string;
}) {
  if (band === "pass") {
    return (
      <span
        className={`inline-flex items-center gap-1 font-semibold text-pass-ink ${className}`}
      >
        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
        Pass
      </span>
    );
  }
  if (band === "borderline") {
    return (
      <span
        className={`inline-flex items-center gap-1 font-semibold text-warn-ink ${className}`}
      >
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
        Borderline
      </span>
    );
  }
  if (band === "below") {
    return (
      <span
        className={`inline-flex items-center gap-1 font-semibold text-err-ink ${className}`}
      >
        <X className="h-4 w-4 shrink-0" aria-hidden="true" />
        Below
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 font-semibold text-warn-ink ${className}`}
    >
      <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      Not enough reliable data
    </span>
  );
}
