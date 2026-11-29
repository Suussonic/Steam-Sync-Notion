import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from "react";
import { SpinnerIcon } from "@/components/ui/Icons";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors " +
  "disabled:cursor-not-allowed disabled:opacity-50";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-strong",
  secondary: "bg-raised text-ink ring-1 ring-line-strong hover:bg-white/10",
  ghost: "text-muted hover:bg-white/5 hover:text-ink",
  danger: "bg-danger/10 text-danger ring-1 ring-danger/30 hover:bg-danger/20",
};

const SIZES: Record<Size, string> = {
  sm: "h-8 px-3 text-xs",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-6 text-sm",
};

/** Class names of a button, for native elements (forms, links) that must look like one. */
export function buttonClasses(variant: Variant = "secondary", size: Size = "md", className = ""): string {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]} ${className}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({ variant, size, loading, icon, className, children, disabled, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClasses(variant, size, className)}
    >
      {loading ? <SpinnerIcon /> : icon}
      {children}
    </button>
  );
}

interface ButtonLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  variant?: Variant;
  size?: Size;
  icon?: ReactNode;
}

/** A link styled as a button; external targets open in a new tab without leaking the referrer. */
export function ButtonLink({ variant, size, icon, className, children, href, target, ...props }: ButtonLinkProps) {
  const external = target === "_blank";
  return (
    <a
      {...props}
      href={href}
      target={target}
      rel={external ? "noopener noreferrer" : undefined}
      className={buttonClasses(variant, size, className)}
    >
      {icon}
      {children}
    </a>
  );
}
