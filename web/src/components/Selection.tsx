import type { ComponentType, ReactNode } from "react";
import { RiCheckLine, RiLoader4Line } from "@remixicon/react";
import { cx } from "@/utils/cx";

export function SelectionCheckbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  disabled,
  className,
}: {
  checked: boolean;
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={indeterminate ? "mixed" : checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={cx(
        "flex size-5 shrink-0 items-center justify-center rounded border outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:pointer-events-none disabled:opacity-40",
        checked || indeterminate
          ? "border-accent-600 bg-accent-600 text-background-primary-default"
          : "border-border-button-default bg-background-primary-default hover:border-border-button-hover",
        className,
      )}
    >
      {indeterminate ? (
        <span
          className="h-0.5 w-2.5 rounded-full bg-background-primary-default"
          aria-hidden
        />
      ) : (
        <RiCheckLine
          className={cx("size-3.5", !checked && "invisible")}
          aria-hidden
        />
      )}
    </button>
  );
}

export function BulkActionButton({
  label,
  icon: Icon,
  onClick,
  destructive,
  disabled,
  loading,
}: {
  label: string;
  icon: ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
  loading?: boolean;
}) {
  const DisplayIcon = loading ? RiLoader4Line : Icon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      title={label}
      className={cx(
        "flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-button-default bg-background-primary-default px-2.5 text-body-2-medium transition-colors outline-none hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring disabled:pointer-events-none disabled:opacity-40",
        destructive
          ? "text-status-rose-text hover:text-status-rose-text"
          : "text-text-secondary hover:text-text-primary",
      )}
    >
      <DisplayIcon
        className={cx("size-3.5 shrink-0", loading && "animate-spin")}
        aria-hidden
      />
      {label}
    </button>
  );
}

export function BulkActionBar({ children }: { children: ReactNode }) {
  return (
    <div
      role="toolbar"
      aria-label="Bulk actions"
      className="shrink-0 flex flex-wrap items-center gap-1.5 border-b border-separator-border bg-background-secondary-default/70 px-3 py-2"
    >
      {children}
    </div>
  );
}
