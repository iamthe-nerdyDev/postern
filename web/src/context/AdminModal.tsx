import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  RiUser3Line,
  RiTeamLine,
  RiCloseLine,
} from "@remixicon/react";
import { useAuth } from "./AuthContext";
import { Button, Select } from "../components/ui";
import { AdminUsersPage } from "../pages/admin/AdminUsersPage";
import { AdminGroupsPage } from "../pages/admin/AdminGroupsPage";
import { cx } from "@/utils/cx";

export type AdminSectionId = "users" | "groups";

const sections: {
  id: AdminSectionId;
  label: string;
  icon: ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
}[] = [
  { id: "users", label: "Users", icon: RiUser3Line },
  { id: "groups", label: "Groups", icon: RiTeamLine },
];

function isAdminSection(
  value: string | null | undefined,
): value is AdminSectionId {
  return Boolean(value && sections.some((s) => s.id === value));
}

const AdminContext = createContext<{
  openAdmin: (section?: string) => void;
} | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used within AdminProvider");
  return ctx;
}

function sectionFromLocation(pathname: string, search: string): AdminSectionId {
  const query = new URLSearchParams(search).get("section");
  if (isAdminSection(query)) return query;
  const tail = pathname.replace(/^\/admin\/?/, "").split("/")[0];
  if (isAdminSection(tail)) return tail;
  return "users";
}

export function AdminProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<AdminSectionId>("users");

  useEffect(() => {
    if (authLoading) return;
    if (!location.pathname.startsWith("/admin")) return;
    if (user?.role !== "owner") {
      navigate("/", { replace: true });
      return;
    }
    setSection(sectionFromLocation(location.pathname, location.search));
    setOpen(true);
  }, [authLoading, location.pathname, location.search, user?.role, navigate]);

  function openAdmin(next?: string) {
    if (user?.role !== "owner") return;
    if (isAdminSection(next)) setSection(next);
    setOpen(true);
  }

  function close() {
    setOpen(false);
    if (location.pathname.startsWith("/admin")) navigate("/");
  }

  return (
    <AdminContext.Provider value={{ openAdmin }}>
      {children}
      {open && user?.role === "owner" ? (
        <AdminModal initialSection={section} onClose={close} />
      ) : null}
    </AdminContext.Provider>
  );
}

function AdminModal({
  initialSection,
  onClose,
}: {
  initialSection: AdminSectionId;
  onClose: () => void;
}) {
  const [active, setActive] = useState<AdminSectionId>(initialSection);

  useEffect(() => {
    setActive(initialSection);
  }, [initialSection]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-neutral-950/40 p-3 backdrop-blur-sm sm:p-8"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Admin"
        className="mx-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-separator-border px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <h2 className="text-title-3-semibold text-text-primary">Admin</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admin"
            className="flex size-10 shrink-0 items-center justify-center rounded-lg text-foreground-icon-secondary hover:bg-background-secondary-hover sm:size-auto sm:p-1.5"
          >
            <RiCloseLine className="size-5" aria-hidden />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 sm:gap-5 sm:p-5 lg:grid-cols-[170px_minmax(0,1fr)] lg:gap-7">
          <div className="flex flex-col gap-1.5 lg:hidden">
            <label
              htmlFor="admin-section-select"
              className="text-caption-1-medium uppercase tracking-[0.06em] text-text-tertiary"
            >
              Section
            </label>
            <Select
              id="admin-section-select"
              aria-label="Admin section"
              value={active}
              onChange={(e) => setActive(e.target.value as AdminSectionId)}
              className="h-11 text-body-medium"
            >
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </Select>
          </div>

          <nav
            aria-label="Admin sections"
            className="hidden lg:flex lg:flex-col lg:self-start"
          >
            {sections.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setActive(s.id)}
                aria-current={active === s.id ? "page" : undefined}
                className={cx(
                  "flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg px-2 text-body-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring lg:h-9 lg:justify-start lg:px-2.5",
                  active === s.id
                    ? "bg-background-secondary-default text-text-primary"
                    : "text-text-secondary hover:bg-background-secondary-default hover:text-text-primary",
                )}
              >
                <s.icon
                  className={cx(
                    "size-[18px] shrink-0",
                    active === s.id
                      ? "text-foreground-icon-primary"
                      : "text-foreground-icon-tertiary",
                  )}
                  aria-hidden
                />
                <span className="truncate">{s.label}</span>
              </button>
            ))}
          </nav>

          <div className="min-w-0">
            {active === "users" && <AdminUsersPage />}
            {active === "groups" && <AdminGroupsPage />}
          </div>
        </div>

        <footer className="flex shrink-0 items-center justify-end border-t border-separator-border px-4 py-3 sm:px-5">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </footer>
      </div>
    </div>
  );
}
