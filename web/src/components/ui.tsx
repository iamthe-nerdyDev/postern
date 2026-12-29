import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { RiArrowDownSLine, RiCheckLine, RiLoader4Line } from "@remixicon/react";
import { Button as BoardButton } from "@/components/base/buttons/button";
import {
  EmptyIllustration,
  type EmptyIllustrationVariant,
} from "./EmptyIllustration";
import { cx } from "@/utils/cx";

export type IconComponent = ComponentType<{
  className?: string;
  "aria-hidden"?: boolean | "true" | "false";
}>;

export function Button({
  loading,
  disabled,
  leadingIcon,
  children,
  ...props
}: Parameters<typeof BoardButton>[0] & { loading?: boolean }) {
  const Spinner: IconComponent = ({ className }) => (
    <RiLoader4Line className={cx(className, "animate-spin")} aria-hidden />
  );
  return (
    <BoardButton
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      leadingIcon={loading ? Spinner : leadingIcon}
    >
      {children}
    </BoardButton>
  );
}

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx(
        "flex h-9 w-full rounded-lg border border-border-button-default bg-background-primary-default px-3 text-body-medium text-text-primary shadow-xs outline-none transition-colors placeholder:text-text-placeholder",
        "hover:border-border-button-hover focus-visible:border-border-focus-ring focus-visible:ring-2 focus-visible:ring-border-focus-ring/25",
        className,
      )}
      {...props}
    />
  );
}

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx(
        "w-full rounded-lg border border-border-button-default bg-background-primary-default px-3 py-2.5 text-body-regular text-text-primary shadow-xs outline-none transition-colors placeholder:text-text-placeholder",
        "hover:border-border-button-hover focus-visible:border-border-focus-ring focus-visible:ring-2 focus-visible:ring-border-focus-ring/25",
        className,
      )}
      {...props}
    />
  );
}

export function Select({
  className,
  wrapperClassName,
  children,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { wrapperClassName?: string }) {
  return (
    <span
      className={cx("relative inline-flex w-full min-w-0", wrapperClassName)}
    >
      <select
        className={cx(
          "flex h-9 w-full cursor-pointer appearance-none rounded-lg border border-border-button-default bg-background-primary-default px-3 pe-8 text-body-medium text-text-primary shadow-xs outline-none transition-colors",
          "hover:border-border-button-hover focus-visible:border-border-focus-ring focus-visible:ring-2 focus-visible:ring-border-focus-ring/25",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <RiArrowDownSLine
        className="pointer-events-none absolute end-2.5 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary"
        aria-hidden
      />
    </span>
  );
}

export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = "Select options…",
  emptyText = "No options",
  ariaLabel,
  disabled,
}: {
  options: Array<{ value: string; label: string; hint?: string }>;
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  emptyText?: string;
  ariaLabel: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const selected = options.filter((option) => value.includes(option.value));
  const summary =
    selected.length === 0
      ? placeholder
      : selected.length <= 2
        ? selected.map((option) => option.label).join(", ")
        : `${selected[0].label} +${selected.length - 1} more`;

  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function toggle(nextValue: string) {
    if (value.includes(nextValue)) onChange(value.filter((item) => item !== nextValue));
    else onChange([...value, nextValue]);
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        className={cx(
          "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-border-button-default bg-background-primary-default px-3 text-start text-body-medium shadow-xs outline-none transition-colors",
          "hover:border-border-button-hover focus-visible:border-border-focus-ring focus-visible:ring-2 focus-visible:ring-border-focus-ring/25 disabled:cursor-not-allowed disabled:opacity-50",
          selected.length === 0 ? "text-text-placeholder" : "text-text-primary"
        )}
      >
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <RiArrowDownSLine className="size-4 shrink-0 text-foreground-icon-tertiary" aria-hidden />
      </button>
      {open && (
        <div
          role="listbox"
          aria-multiselectable="true"
          aria-label={ariaLabel}
          className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-64 overflow-y-auto rounded-xl border border-border-button-default bg-background-primary-default p-1.5 shadow-lg"
        >
          {options.length === 0 ? (
            <p className="px-2 py-2 text-body-2-regular text-text-tertiary">{emptyText}</p>
          ) : (
            options.map((option) => {
              const checked = value.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={checked}
                  onClick={() => toggle(option.value)}
                  className="flex min-h-10 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-body-2-medium text-text-primary transition-colors hover:bg-background-secondary-hover sm:min-h-0"
                >
                  <span
                    className={cx(
                      "flex size-4 shrink-0 items-center justify-center rounded border",
                      checked
                        ? "border-accent-600 bg-accent-600 text-background-primary-default"
                        : "border-border-button-default"
                    )}
                  >
                    {checked && <RiCheckLine className="size-3" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.hint && (
                      <span className="block truncate text-caption-1-medium text-text-tertiary">
                        {option.hint}
                      </span>
                    )}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col gap-1.5", className)}>
      <span className="text-body-medium text-text-primary">{label}</span>
      {children}
      {hint ? (
        <span className="text-body-2-regular text-text-tertiary">{hint}</span>
      ) : null}
    </div>
  );
}

export function Card({
  title,
  icon: Icon,
  action,
  flush,
  children,
  className,
  innerClassName,
}: {
  title?: ReactNode;
  icon?: IconComponent;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
  className?: string;
  innerClassName?: string;
}) {
  return (
    <section
      className={cx(
        "flex min-w-0 flex-col overflow-hidden rounded-xl border border-border-button-default bg-background-primary-default",
        className,
      )}
    >
      {title ? (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-separator-border px-4 py-2">
          <h2 className="flex min-w-0 items-center gap-2 font-display text-body-medium font-semibold text-text-primary">
            {Icon ? (
              <Icon
                className="size-[18px] shrink-0 text-foreground-icon-tertiary"
                aria-hidden
              />
            ) : null}
            <span className="truncate">{title}</span>
          </h2>
          {action ? (
            <div className="flex shrink-0 items-center gap-2">{action}</div>
          ) : null}
        </header>
      ) : null}
      <div className={cx("min-w-0 flex-1", !flush && "p-4", innerClassName)}>
        {children}
      </div>
    </section>
  );
}

export type Tone = "neutral" | "good" | "warn" | "bad" | "accent" | "testnet";

const toneClasses: Record<Tone, string> = {
  neutral: "bg-background-secondary-default text-text-secondary",
  good: "bg-status-lime-background text-status-lime-text",
  warn: "bg-status-yellow-background text-status-yellow-text",
  bad: "bg-status-rose-background text-status-rose-text",
  accent: "bg-status-cyan-background text-status-cyan-text",
  testnet: "bg-status-orange-background text-status-orange-text",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-caption-1-medium",
        toneClasses[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const AVATAR_PALETTES: Array<[string, string]> = [
  ["#b45309", "#d97706"],
  ["#047857", "#059669"],
  ["#0f766e", "#0d9488"],
  ["#0369a1", "#0284c7"],
  ["#4338ca", "#4f46e5"],
  ["#6d28d9", "#7c3aed"],
  ["#a21caf", "#c026d3"],
  ["#be123c", "#e11d48"],
  ["#b91c1c", "#dc2626"],
  ["#c2410c", "#ea580c"],
  ["#4d7c0f", "#65a30d"],
  ["#0e7490", "#0891b2"],
  ["#1d4ed8", "#2563eb"],
  ["#7e22ce", "#9333ea"],
  ["#be185d", "#db2777"],
  ["#334155", "#475569"],
];

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function initialsOf(name: string): string {
  const cleaned = (name ?? "").trim();
  if (!cleaned) return "?";
  if (cleaned.includes("@")) {
    const local = cleaned.split("@")[0].replace(/[^a-zA-Z0-9]/g, "");
    return (local.slice(0, 2) || "?").toUpperCase();
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({
  name,
  seed,
  size = 36,
}: {
  name: string;
  seed?: string;
  size?: number;
}) {
  const initials = initialsOf(name);
  const hash = hashSeed((seed || name || "?").toLowerCase());
  const [from, to] = AVATAR_PALETTES[hash % AVATAR_PALETTES.length];
  const angle = 45 + (hash % 4) * 90;
  return (
    <div
      className="flex shrink-0 select-none items-center justify-center rounded-full font-semibold tracking-[0.01em] text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.16)]"
      style={{
        width: size,
        height: size,
        fontSize: Math.max(
          10,
          Math.round(size * (initials.length > 1 ? 0.36 : 0.42)),
        ),
        backgroundImage: `linear-gradient(${angle}deg, ${from}, ${to})`,
      }}
      title={name}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

export function Empty({
  illustration = "mail",
  title,
  children,
  action,
}: {
  illustration?: EmptyIllustrationVariant;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
      <EmptyIllustration variant={illustration} />
      <div className="flex max-w-[44ch] flex-col gap-1.5">
        <h3 className="font-display text-title-3-semibold text-text-primary">
          {title}
        </h3>
        {children ? (
          <p className="text-body-2-regular text-text-secondary">{children}</p>
        ) : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cx(
        "animate-pulse rounded-md bg-background-secondary-default",
        className,
      )}
    />
  );
}

export function PageHeader({
  title,
  description,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("-mx-4 -mt-8 mb-8 sm:-mx-8", className)}>
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-separator-border px-4 pt-10 pb-8 sm:px-8">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-display-4-medium text-text-primary">{title}</h1>
          {description ? (
            <p className="max-w-[64ch] text-body-regular text-text-secondary">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>
      <div aria-hidden className="h-6 border-b border-separator-border" />
    </div>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors outline-none",
        "focus-visible:ring-2 focus-visible:ring-border-focus-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background-primary-default",
        checked
          ? "bg-[var(--switch-track-on)]"
          : "bg-[var(--switch-track-off)]",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <span
        className={cx(
          "inline-block size-5 rounded-full bg-white shadow-sm transition-transform",
          checked ? "translate-x-[22px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
