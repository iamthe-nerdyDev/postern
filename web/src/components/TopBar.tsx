import {
  RiArrowLeftLine,
  RiMenuLine,
  RiMoonLine,
  RiSidebarUnfoldLine,
  RiSunLine,
} from "@remixicon/react";
import { cx } from "@/utils/cx";
import { useTheme } from "../lib/theme";

export function ThemeToggle() {
  const { dark, toggle } = useTheme();
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="flex size-10 items-center justify-center rounded-full text-foreground-icon-secondary transition-colors hover:bg-background-secondary-hover hover:text-foreground-icon-primary sm:size-9"
    >
      {dark ? (
        <RiSunLine className="size-5" aria-hidden />
      ) : (
        <RiMoonLine className="size-5" aria-hidden />
      )}
    </button>
  );
}

export function TopBar({
  title,
  subtitle,
  onMenu,
  onBack,
  sidebarCollapsed = false,
  actions,
}: {
  title: string;
  subtitle?: string;
  onMenu?: () => void;
  onBack?: () => void;
  sidebarCollapsed?: boolean;
  actions?: React.ReactNode;
}) {
  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-separator-border bg-background-full/85 px-4 backdrop-blur-md sm:px-6">
      <div className="flex min-w-0 items-center gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            aria-label="Go back"
            title="Go back"
            className="-ms-2 flex size-10 shrink-0 items-center justify-center rounded-full text-foreground-icon-secondary hover:bg-background-secondary-hover lg:hidden"
          >
            <RiArrowLeftLine className="size-5" aria-hidden />
          </button>
        ) : null}
        {onMenu ? (
          <button
            onClick={onMenu}
            aria-label={sidebarCollapsed ? "Show sidebar" : "Open menu"}
            title={sidebarCollapsed ? "Show sidebar" : "Open menu"}
            className={cx(
              "-ms-2 flex size-10 shrink-0 items-center justify-center rounded-full text-foreground-icon-secondary hover:bg-background-secondary-hover",
              onBack && "hidden lg:flex",
              !sidebarCollapsed && "lg:hidden",
            )}
          >
            {sidebarCollapsed ? (
              <RiSidebarUnfoldLine className="size-5" aria-hidden />
            ) : (
              <RiMenuLine className="size-5" aria-hidden />
            )}
          </button>
        ) : null}
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-col text-body-medium"
        >
          <span className="truncate font-display text-[1.0625rem] font-semibold text-text-primary">
            {title}
          </span>
          {subtitle ? (
            <span className="truncate text-body-2-regular text-text-tertiary">
              {subtitle}
            </span>
          ) : null}
        </nav>
      </div>
      <div className="flex items-center gap-2">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  );
}
