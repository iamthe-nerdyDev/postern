import { useEffect, useState, type ReactNode } from "react";
import { RiPencilLine } from "@remixicon/react";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";
import { useSettings } from "../context/SettingsModal";
import { useSidebar } from "../context/SidebarContext";
import { useMediaQuery } from "../lib/useMediaQuery";
import { cx } from "@/utils/cx";

export function AppShell({
  title,
  subtitle,
  actions,
  activeMailboxId,
  onCompose,
  fill = false,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  activeMailboxId?: string;
  onCompose?: () => void;
  fill?: boolean;
  children: ReactNode;
}) {
  const { openSettings } = useSettings();
  const isDesktopNav = useMediaQuery("(min-width: 1024px)");
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleSidebar,
    setCollapsed: setSidebarCollapsed,
  } = useSidebar();
  const [mobileNav, setMobileNav] = useState(false);

  useEffect(() => {
    function onTourSidebar(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      setMobileNav(Boolean(detail?.open));
    }
    window.addEventListener("postern:tour-sidebar", onTourSidebar);
    return () =>
      window.removeEventListener("postern:tour-sidebar", onTourSidebar);
  }, []);

  const desktopSidebar = (
    <Sidebar
      activeMailboxId={activeMailboxId}
      onOpenSettings={(section) => openSettings(section)}
      onCollapse={() => setSidebarCollapsed(true)}
      onCompose={onCompose}
    />
  );
  const mobileSidebar = (
    <Sidebar
      activeMailboxId={activeMailboxId}
      onOpenSettings={(section) => {
        setMobileNav(false);
        openSettings(section);
      }}
      onClose={() => setMobileNav(false)}
      onCompose={onCompose}
    />
  );

  return (
    <div className="flex h-dvh bg-background-full">
      <div
        aria-hidden={sidebarCollapsed || undefined}
        inert={sidebarCollapsed || undefined}
        className={cx(
          "hidden h-full shrink-0 overflow-hidden border-separator-border transition-[width] duration-300 ease-out lg:block",
          sidebarCollapsed ? "w-0 border-e-0" : "w-[260px] border-e",
        )}
      >
        <div className="h-full w-[260px]">{desktopSidebar}</div>
      </div>

      <div
        aria-hidden={!mobileNav || undefined}
        inert={!mobileNav || undefined}
        className={cx(
          "fixed inset-0 z-40 lg:hidden",
          !mobileNav && "pointer-events-none",
        )}
      >
        <button
          tabIndex={mobileNav ? 0 : -1}
          className={cx(
            "absolute inset-0 bg-neutral-950/30 transition-opacity duration-300",
            mobileNav ? "opacity-100" : "opacity-0",
          )}
          aria-label={mobileNav ? "Close menu" : undefined}
          onClick={() => setMobileNav(false)}
        />
        <div
          className={cx(
            "absolute inset-y-0 start-0 w-[280px] border-e border-separator-border bg-background-secondary-default transition-transform duration-300 ease-out",
            mobileNav
              ? "translate-x-0"
              : "-translate-x-full rtl:translate-x-full",
          )}
        >
          {mobileSidebar}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          title={title}
          subtitle={subtitle}
          onMenu={() => {
            if (isDesktopNav) toggleSidebar();
            else setMobileNav(true);
          }}
          sidebarCollapsed={sidebarCollapsed}
          actions={actions}
        />
        <div
          className={cx(
            "min-h-0 flex-1 relative",
            fill ? "flex flex-col overflow-hidden" : "overflow-y-auto",
          )}
        >
          {children}
          {onCompose && !isDesktopNav && (
            <button
              type="button"
              onClick={onCompose}
              aria-label="Compose"
              data-tour="compose-button"
              className="fixed px-3.25 text-sm font-display gap-1.5 font-medium h-10 bottom-6 end-6 z-20 flex items-center justify-center rounded-full border border-border-button-default bg-background-primary-default shadow-xl text-text-primary hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring"
            >
              <RiPencilLine className="size-4" aria-hidden />
              Compose
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
