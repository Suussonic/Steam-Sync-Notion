import type { SelectHTMLAttributes } from "react";

export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      {...props}
      className={`h-8 rounded-lg border border-line-strong bg-raised px-2 text-xs text-ink focus:border-accent ${className}`}
    />
  );
}
