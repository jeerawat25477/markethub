"use client";

import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

/** 1–5 stars as a radio group: arrow keys move, each star has a spoken label. */
export function StarInput({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: (n: number) => string }) {
  return (
    <div className="flex gap-1" role="radiogroup">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className="cursor-pointer rounded focus-within:outline-2 focus-within:outline-ring">
          <input type="radio" name="rating" value={n} checked={value === n} onChange={() => onChange(n)} className="sr-only" data-testid={`star-${n}`} />
          <span className="sr-only">{label(n)}</span>
          <Star aria-hidden className={cn("size-7 text-rating", n <= value ? "fill-current" : "fill-none")} />
        </label>
      ))}
    </div>
  );
}

/** Read-only stars for a whole number rating. */
export function Stars({ value, label, className }: { value: number; label: string; className?: string }) {
  return (
    <span className={cn("flex text-rating", className)} role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} aria-hidden className={cn("size-4", n <= Math.round(value) ? "fill-current" : "fill-none")} />
      ))}
    </span>
  );
}
