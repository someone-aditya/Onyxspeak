import type {
  ButtonHTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { AlertCircle, CheckCircle2, Info, Loader2, AlertTriangle, X } from "lucide-react";

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "accent-outline";
type ButtonSize = "sm" | "md" | "lg";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary:
    "bg-[#38BDF8] text-[#060709] font-semibold shadow-[0_0_20px_rgba(56,189,248,0.16)] hover:bg-[#56CAFA] active:bg-[#0EA5E9] disabled:opacity-45",
  secondary:
    "border border-[#262A33] bg-[#171A20] text-[#E2E8F0] onyx-surface-edge hover:border-[#38BDF8]/55 hover:bg-[#1E222A] disabled:opacity-45",
  ghost: "text-[#94A3B8] hover:bg-[#171A20] hover:text-[#E2E8F0] disabled:opacity-45",
  danger:
    "border border-red-500/40 bg-red-500/12 text-red-200 hover:bg-red-500/20 hover:border-red-400/60 disabled:opacity-45",
  "accent-outline":
    "border border-[#38BDF8]/50 bg-[#38BDF8]/10 text-[#38BDF8] hover:bg-[#38BDF8]/20 disabled:opacity-45",
};

const BUTTON_SIZES: Record<ButtonSize, string> = {
  sm: "px-2.5 py-1.5 text-xs gap-1.5 rounded-md",
  md: "px-3.5 py-2 text-xs gap-2 rounded-lg",
  lg: "px-5 py-2.5 text-sm gap-2 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
}

export function Button({
  variant = "secondary",
  size = "md",
  loading = false,
  disabled,
  className = "",
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8] disabled:cursor-not-allowed ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="size-3.5 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({
  children,
  className = "",
  variant = "surface",
}: {
  children: ReactNode;
  className?: string;
  variant?: "surface" | "inset" | "highlight" | "private";
}) {
  const base =
    variant === "inset"
      ? "rounded-lg border border-[#262A33] bg-[#060709]"
      : variant === "highlight"
        ? "rounded-xl border border-[#38BDF8]/45 bg-[#0F1014] onyx-surface-edge"
        : variant === "private"
          ? "rounded-xl border border-[#A78BFA]/35 bg-[#0B0714] onyx-surface-edge"
          : "rounded-xl border border-[#262A33] bg-[#0F1014] onyx-surface-edge";

  return <div className={`${base} ${className}`}>{children}</div>;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#262A33]/80 pb-4">
      <div className="min-w-0 space-y-1">
        {eyebrow && (
          <div className="font-mono text-[11px] tracking-[0.2em] text-[#38BDF8] uppercase">
            {eyebrow}
          </div>
        )}
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#E4E7EC]">{title}</h1>
        {description && (
          <p className="max-w-2xl text-xs leading-relaxed text-[#94A3B8]">{description}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] transition-colors focus:border-[#38BDF8] focus:outline-none disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

export function Textarea({ className = "", ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0] placeholder:text-[#64748B] transition-colors focus:border-[#38BDF8] focus:outline-none disabled:opacity-50 ${className}`}
      {...rest}
    />
  );
}

export function Select({
  className = "",
  children,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`rounded-lg border border-[#262A33] bg-[#060709] px-3 py-2 text-xs text-[#E2E8F0] transition-colors focus:border-[#38BDF8] focus:outline-none disabled:opacity-50 ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
}

export type StatusTone = "neutral" | "cyan" | "violet" | "success" | "warning" | "error";

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: "border-[#262A33] bg-[#171A20] text-[#94A3B8]",
  cyan: "border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#38BDF8]",
  violet: "border-[#A78BFA]/35 bg-[#A78BFA]/10 text-[#A78BFA]",
  success: "border-emerald-500/35 bg-emerald-500/10 text-emerald-300",
  warning: "border-amber-500/35 bg-amber-500/10 text-amber-200",
  error: "border-red-500/35 bg-red-500/10 text-red-300",
};

export function StatusTag({
  tone = "neutral",
  icon,
  children,
  className = "",
}: {
  tone?: StatusTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}

export function ProgressBar({
  value,
  label,
  tone = "cyan",
}: {
  value: number;
  label?: string;
  tone?: "cyan" | "violet" | "success" | "warning";
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const barColor =
    tone === "violet"
      ? "bg-[#A78BFA]"
      : tone === "success"
        ? "bg-emerald-400"
        : tone === "warning"
          ? "bg-amber-400"
          : "bg-[#38BDF8]";

  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Progress"}
      className="h-2 w-full overflow-hidden rounded-full bg-[#171A20]"
    >
      <div
        className={`h-full transition-all duration-200 ${barColor}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}

export function RadialGauge({
  value,
  size = 54,
  strokeWidth = 5,
  tone = "cyan",
  label,
}: {
  value: number | null;
  size?: number;
  strokeWidth?: number;
  tone?: "cyan" | "violet" | "success" | "warning";
  label: string;
}) {
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = value === null ? 0 : Math.max(0, Math.min(100, value));
  const offset = circumference - (clamped / 100) * circumference;
  const stroke =
    tone === "violet"
      ? "#A78BFA"
      : tone === "success"
        ? "#34D399"
        : tone === "warning"
          ? "#FBBF24"
          : "#38BDF8";

  return (
    <div
      className="relative inline-flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#171A20"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-all duration-300"
        />
      </svg>
      <span className="absolute font-mono text-[11px] font-semibold text-[#E4E7EC] tabular-nums">
        {value === null ? "—" : `${Math.round(clamped)}%`}
      </span>
    </div>
  );
}

export function InlineAlert({
  tone = "info",
  title,
  children,
  onDismiss,
}: {
  tone?: "info" | "success" | "warning" | "error";
  title?: string;
  children: ReactNode;
  onDismiss?: () => void;
}) {
  const style =
    tone === "error"
      ? "border-red-500/40 bg-red-500/10 text-red-200"
      : tone === "warning"
        ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
        : tone === "success"
          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
          : "border-[#38BDF8]/40 bg-[#38BDF8]/10 text-[#E2E8F0]";

  const Icon =
    tone === "error"
      ? AlertCircle
      : tone === "warning"
        ? AlertTriangle
        : tone === "success"
          ? CheckCircle2
          : Info;

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-3 rounded-lg border px-4 py-3 text-xs ${style}`}
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <Icon className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 space-y-0.5">
          {title && <div className="font-semibold">{title}</div>}
          <div className="leading-relaxed">{children}</div>
        </div>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="shrink-0 rounded p-0.5 opacity-75 hover:opacity-100"
        >
          <X className="size-3.5" />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#262A33] bg-[#0F1014]/60 px-6 py-10 text-center">
      <div className="mb-3 flex size-10 items-center justify-center rounded-lg border border-[#262A33] bg-[#171A20] text-[#38BDF8]">
        {icon}
      </div>
      <div className="font-display text-sm font-semibold text-[#E2E8F0]">{title}</div>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#94A3B8]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = "h-12 w-full rounded-lg" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`onyx-skeleton border border-[#262A33]/60 ${className}`} />
  );
}
