import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  RiInboxLine,
  RiMailLine,
  RiBookmark3Line,
  RiGroupLine,
  RiMegaphoneLine,
  RiSpam2Line,
  RiSettings4Line,
  RiShieldUserLine,
  RiLogoutBoxRLine,
  RiSidebarFoldLine,
  RiCalendarScheduleLine,
  RiContactsBook2Line,
  RiPriceTag3Line,
  RiAddLine,
  RiCompass3Line,
  RiDraftLine,
  RiDeleteBin6Line,
  RiArchiveLine,
  RiNotificationOffLine,
  RiInstallLine,
  RiArrowRightSLine,
  RiStarLine,
  RiSendPlaneLine,
  RiPencilLine,
} from "@remixicon/react";
import { api } from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAuth } from "../context/AuthContext";
import { useLabels } from "../context/LabelsContext";
import { useTour } from "../context/TourContext";
import { useAdmin } from "../context/AdminModal";
import { labelColor } from "../lib/labels";
import { promptPwaInstall, usePwaInstall } from "../lib/pwa";
import { resolveActiveMailbox, withMailboxParam } from "../lib/mailbox";
import { Avatar, Button, Select } from "./ui";
import { PosternLogo } from "./PosternLogo";
import { cx } from "@/utils/cx";
import { cn } from "../lib/utils";

const CATEGORY_NAV: Array<{
  id: "primary" | "important" | "social" | "promotions";
  label: string;
  icon: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
}> = [
  { id: "primary", label: "Primary", icon: RiInboxLine },
  { id: "important", label: "Important", icon: RiBookmark3Line },
  { id: "social", label: "Social", icon: RiGroupLine },
  { id: "promotions", label: "Promotions", icon: RiMegaphoneLine },
];

const CATEGORY_FILTERS = new Set([
  "all",
  "primary",
  "important",
  "social",
  "promotions",
  "spam",
]);

type SidebarSection = "categories" | "labels" | "folders" | "account";

const SECTION_STORAGE_KEY = "postern-sidebar-sections";
const DEFAULT_SECTIONS: Record<SidebarSection, boolean> = {
  categories: true,
  labels: false,
  folders: true,
  account: false,
};

function readSectionState(): Record<SidebarSection, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_STORAGE_KEY);
    if (!raw) return DEFAULT_SECTIONS;
    const parsed = JSON.parse(raw) as Partial<Record<SidebarSection, boolean>>;
    return { ...DEFAULT_SECTIONS, ...parsed };
  } catch {
    return DEFAULT_SECTIONS;
  }
}

function UnreadBadge({ count, label }: { count: number; label: string }) {
  if (count <= 0) return null;
  return (
    <span
      aria-label={`${count} unread`}
      title={`${count} unread in ${label}`}
      className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-background-tertiary-default px-1.5 text-caption-1-semibold text-[10px] tabular-nums text-text-secondary"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

function NavRow({
  active,
  onClick,
  icon: Icon,
  children,
  endsAdornment,
  dataTour,
}: {
  active?: boolean;
  onClick?: () => void;
  icon?: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
  children: React.ReactNode;
  endsAdornment?: React.ReactNode;
  dataTour?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      data-tour={dataTour}
      className={cx(
        "flex h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-body-medium transition-colors outline-none lg:h-8",
        "focus-visible:ring-2 focus-visible:ring-border-focus-ring",
        active
          ? "bg-background-primary-default text-text-primary ring-1 ring-separator-border"
          : "text-text-secondary hover:bg-background-primary-hover hover:text-text-primary",
      )}
    >
      {Icon ? (
        <Icon
          className={cx(
            "size-[18px] shrink-0",
            active
              ? "text-foreground-icon-primary"
              : "text-foreground-icon-tertiary",
          )}
          aria-hidden
        />
      ) : null}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {endsAdornment ? <span className="shrink-0">{endsAdornment}</span> : null}
    </button>
  );
}

function SectionLabel({
  children,
  action,
  className,
  dataTour,
  open,
  onToggle,
}: {
  children: React.ReactNode;
  className?: string;
  action?: React.ReactNode;
  dataTour?: string;
  open?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div
      data-tour={dataTour}
      className={cn(
        "flex items-center justify-between gap-1 px-2 pb-1 pt-3",
        className,
      )}
    >
      {onToggle ? (
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-1 rounded-md text-start text-caption-1-medium uppercase text-text-tertiary outline-none transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          <RiArrowRightSLine
            className={cx(
              "size-3.5 shrink-0 transition-transform duration-150",
              open && "rotate-90",
            )}
            aria-hidden
          />
          <span className="min-w-0 truncate">{children}</span>
        </button>
      ) : (
        <p className="min-w-0 flex-1 truncate text-caption-1-medium uppercase text-text-tertiary">
          {children}
        </p>
      )}
      {action}
    </div>
  );
}

export function Sidebar({
  activeMailboxId,
  onOpenSettings,
  onClose,
  onCollapse,
  onCompose,
}: {
  activeMailboxId?: string;
  onOpenSettings: (section?: string) => void;
  onClose?: () => void;
  onCollapse?: () => void;
  onCompose?: () => void;
}) {
  const { user, logout } = useAuth();
  const { labels } = useLabels();
  const { startTour } = useTour();
  const { openAdmin } = useAdmin();
  const pwa = usePwaInstall();
  const [openSections, setOpenSections] =
    useState<Record<SidebarSection, boolean>>(readSectionState);
  const [signOutOpen, setSignOutOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollKey = onClose
    ? "postern-sidebar-scroll-mobile"
    : "postern-sidebar-scroll";
  const navigate = useNavigate();
  const location = useLocation();
  const { data: mailboxData } = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const boxes = mailboxData ?? [];

  const params = new URLSearchParams(location.search);
  const requestedMailboxId = params.get("mailbox") ?? activeMailboxId;
  const selectedMailbox = resolveActiveMailbox(boxes, requestedMailboxId);
  const selectedMailboxId = selectedMailbox?.id ?? null;
  const activeLabelId = params.get("label");
  const pathname = location.pathname;
  const isTrashView =
    pathname === "/trash" ||
    (pathname.startsWith("/t/") && params.get("from") === "trash");
  const isArchivedView =
    pathname === "/archived" ||
    (pathname.startsWith("/t/") && params.get("from") === "archived");
  const isStarredView =
    pathname === "/starred" ||
    (pathname.startsWith("/t/") && params.get("from") === "starred");
  const isSentView =
    pathname === "/sent" ||
    (pathname.startsWith("/t/") && params.get("from") === "sent");
  const isFolderView =
    isTrashView || isArchivedView || isStarredView || isSentView;
  const isInbox = pathname === "/" || pathname.startsWith("/t/");
  const categoryParam = params.get("category");
  const activeCategory =
    isInbox && !isFolderView && !activeLabelId
      ? categoryParam && CATEGORY_FILTERS.has(categoryParam)
        ? categoryParam
        : "primary"
      : null;
  const unreadByCategory = selectedMailbox?.categoryUnreadCounts ?? {
    primary: 0,
    important: 0,
    social: 0,
    promotions: 0,
    spam: 0,
  };
  const totalUnread = selectedMailbox?.unreadCount ?? 0;

  function inboxUrl(
    opts: { category?: string; label?: string; mailboxId?: string } = {},
  ) {
    const next = new URLSearchParams();
    const mailbox = opts.mailboxId ?? selectedMailboxId;
    if (mailbox) next.set("mailbox", mailbox);
    if (opts.category && opts.category !== "primary")
      next.set("category", opts.category);
    if (opts.label) next.set("label", opts.label);
    const q = next.toString();
    return q ? `/?${q}` : "/";
  }

  function go(path: string) {
    navigate(path);
    onClose?.();
  }

  function toggleSection(section: SidebarSection) {
    setOpenSections((prev) => {
      const next = { ...prev, [section]: !prev[section] };
      try {
        localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage failures */
      }
      return next;
    });
  }

  const personal = boxes.filter((m) => m.type === "personal");
  const groups = boxes.filter((m) => m.type === "group");

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    try {
      const saved = Number(sessionStorage.getItem(scrollKey) || "0");
      if (saved > 0) el.scrollTop = saved;
    } catch {
      /* ignore storage failures */
    }
  }, [scrollKey]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => {
      try {
        sessionStorage.setItem(scrollKey, String(el.scrollTop));
      } catch {
        /* ignore storage failures */
      }
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [scrollKey]);

  useEffect(() => {
    if (!signOutOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setSignOutOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [signOutOpen]);

  useEffect(() => {
    function onTourSection(e: Event) {
      const detail = (e as CustomEvent<{ section?: SidebarSection; open?: boolean }>)
        .detail;
      const section = detail?.section;
      if (!section) return;
      const open = detail.open ?? true;
      setOpenSections((prev) =>
        prev[section] === open ? prev : { ...prev, [section]: open },
      );
    }
    window.addEventListener("postern:tour-section", onTourSection);
    return () =>
      window.removeEventListener("postern:tour-section", onTourSection);
  }, []);

  return (
    <>
      <aside className="flex h-full w-full flex-col bg-background-secondary-default">
        <div
          ref={scrollRef}
          className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 pb-2 [scrollbar-width:none]"
        >
          <div className="flex items-center justify-between px-1 pt-1">
            <Link to={inboxUrl()} className="flex h-8 items-center">
              <PosternLogo markClassName="size-6" />
            </Link>
            {onClose || onCollapse ? (
              <button
                type="button"
                onClick={onCollapse ?? onClose}
                aria-label={onCollapse ? "Hide sidebar" : "Close menu"}
                title={onCollapse ? "Hide sidebar" : "Close menu"}
                className="flex size-10 items-center justify-center rounded-full text-foreground-icon-secondary hover:bg-background-secondary-hover lg:size-8"
              >
                <RiSidebarFoldLine className="size-5 lg:size-4" aria-hidden />
              </button>
            ) : null}
          </div>

          <nav className="flex flex-col gap-0.5" aria-label="Mailboxes">
            <div data-tour="sidebar-mailboxes">
              <div className="flex items-center gap-1 pt-3 pb-1">
                <SectionLabel className="py-0 pr-0">Mailbox</SectionLabel>
                {selectedMailbox && selectedMailbox.isMuted ? (
                  <span
                    role="img"
                    aria-label="Notifications muted"
                    title="Notifications muted"
                    className="flex shrink-0 items-center"
                  >
                    <RiNotificationOffLine
                      className="size-3.5 text-foreground-icon-tertiary"
                      aria-hidden
                    />
                  </span>
                ) : null}
              </div>
              <Select
                aria-label="Mailbox"
                value={selectedMailboxId ?? ""}
                disabled={boxes.length === 0}
                onChange={(e) => {
                  const mailboxId = e.target.value;
                  if (mailboxId && mailboxId !== selectedMailboxId) {
                    go(inboxUrl({ mailboxId }));
                  }
                }}
                className="h-9 w-full lg:h-8"
              >
                {personal.length > 0 && (
                  <optgroup label="Personal">
                    {personal.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName || m.address}
                      </option>
                    ))}
                  </optgroup>
                )}
                {groups.length > 0 && (
                  <optgroup label="Groups">
                    {groups.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.displayName || m.address}
                        {m.isMuted ? " (muted)" : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
              </Select>
            </div>

            {onCompose && (
              <Button
                type="button"
                onClick={onCompose}
                leadingIcon={RiPencilLine}
                data-tour="compose-button"
                className="w-full items-center gap-1 rounded-lg px-2 text-start text-body-medium h-9 my-2 hidden lg:flex"
              >
                Compose
              </Button>
            )}

            <div data-tour="sidebar-categories">
              <SectionLabel
                open={openSections.categories}
                onToggle={() => toggleSection("categories")}
              >
                Categories
              </SectionLabel>
              {openSections.categories &&
                CATEGORY_NAV.map((cat) => {
                  const active =
                    isInbox &&
                    !isFolderView &&
                    !activeLabelId &&
                    activeCategory === cat.id;
                  return (
                    <NavRow
                      key={cat.id}
                      active={active}
                      onClick={() => go(inboxUrl({ category: cat.id }))}
                      icon={cat.icon}
                      endsAdornment={
                        <UnreadBadge
                          count={unreadByCategory[cat.id]}
                          label={cat.label}
                        />
                      }
                    >
                      {cat.label}
                    </NavRow>
                  );
                })}
            </div>

            <div data-tour="sidebar-labels">
              <SectionLabel
                open={openSections.labels}
                onToggle={() => toggleSection("labels")}
                action={
                  <button
                    type="button"
                    onClick={() => onOpenSettings("labels")}
                    aria-label="New label"
                    className="flex size-9 rounded-full items-center justify-center text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary lg:size-auto lg:p-1"
                  >
                    <RiAddLine className="size-4" aria-hidden />
                  </button>
                }
              >
                Labels
              </SectionLabel>
              {openSections.labels &&
                (labels.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onOpenSettings("labels")}
                    className="flex h-10 w-full items-center gap-2 rounded-lg px-2 text-start text-body-2-regular text-text-tertiary hover:bg-background-primary-hover hover:text-text-secondary lg:h-8"
                  >
                    <RiPriceTag3Line className="size-4" aria-hidden />
                    Create a label
                  </button>
                ) : (
                  labels.map((label) => (
                    <NavRow
                      key={label.id}
                      active={
                        isInbox && !isFolderView && activeLabelId === label.id
                      }
                      onClick={() => go(inboxUrl({ label: label.id }))}
                      icon={() => (
                        <span
                          className={cx(
                            "block size-2 rounded-full",
                            labelColor(label.color).dot,
                          )}
                        />
                      )}
                    >
                      {label.name}
                    </NavRow>
                  ))
                ))}
            </div>

            <SectionLabel
              open={openSections.folders}
              onToggle={() => toggleSection("folders")}
            >
              Folders
            </SectionLabel>
            {openSections.folders && (
              <>
                <NavRow
                  active={
                    isInbox &&
                    !isFolderView &&
                    !activeLabelId &&
                    activeCategory === "all"
                  }
                  onClick={() => go(inboxUrl({ category: "all" }))}
                  icon={RiMailLine}
                  endsAdornment={
                    <UnreadBadge count={totalUnread} label="All mail" />
                  }
                >
                  All mail
                </NavRow>
                <NavRow
                  active={isStarredView}
                  onClick={() =>
                    go(withMailboxParam("/starred", selectedMailboxId))
                  }
                  icon={RiStarLine}
                >
                  Starred
                </NavRow>
                <NavRow
                  active={isSentView}
                  onClick={() =>
                    go(withMailboxParam("/sent", selectedMailboxId))
                  }
                  icon={RiSendPlaneLine}
                >
                  Sent
                </NavRow>
                <NavRow
                  active={pathname === "/drafts"}
                  onClick={() =>
                    go(withMailboxParam("/drafts", selectedMailboxId))
                  }
                  icon={RiDraftLine}
                >
                  Drafts
                </NavRow>
                <NavRow
                  active={pathname === "/scheduled"}
                  onClick={() =>
                    go(withMailboxParam("/scheduled", selectedMailboxId))
                  }
                  icon={RiCalendarScheduleLine}
                  dataTour="sidebar-scheduled"
                >
                  Scheduled
                </NavRow>
                <NavRow
                  active={isArchivedView}
                  onClick={() =>
                    go(withMailboxParam("/archived", selectedMailboxId))
                  }
                  icon={RiArchiveLine}
                >
                  Archived
                </NavRow>
                <NavRow
                  active={
                    isInbox &&
                    !isFolderView &&
                    !activeLabelId &&
                    activeCategory === "spam"
                  }
                  onClick={() => go(inboxUrl({ category: "spam" }))}
                  icon={RiSpam2Line}
                  endsAdornment={
                    <UnreadBadge count={unreadByCategory.spam} label="Spam" />
                  }
                >
                  Spam
                </NavRow>
                <NavRow
                  active={isTrashView}
                  onClick={() =>
                    go(withMailboxParam("/trash", selectedMailboxId))
                  }
                  icon={RiDeleteBin6Line}
                >
                  Trash
                </NavRow>
                <NavRow
                  active={pathname === "/contacts"}
                  onClick={() =>
                    go(withMailboxParam("/contacts", selectedMailboxId))
                  }
                  icon={RiContactsBook2Line}
                  dataTour="sidebar-contacts"
                >
                  Contacts
                </NavRow>
              </>
            )}

            <SectionLabel
              dataTour="sidebar-account"
              open={openSections.account}
              onToggle={() => toggleSection("account")}
            >
              Account
            </SectionLabel>
            {openSections.account && (
              <>
                <NavRow
                  onClick={() => {
                    onOpenSettings();
                    onClose?.();
                  }}
                  icon={RiSettings4Line}
                  dataTour="sidebar-settings"
                >
                  Settings
                </NavRow>
                {pwa.canInstall && (
                  <NavRow
                    onClick={() => {
                      onClose?.();
                      void promptPwaInstall();
                    }}
                    icon={RiInstallLine}
                  >
                    Install app
                  </NavRow>
                )}
                <NavRow
                  onClick={() => {
                    onClose?.();
                    startTour();
                  }}
                  icon={RiCompass3Line}
                >
                  Take a tour
                </NavRow>
                {user?.role === "owner" && (
                  <NavRow
                    onClick={() => {
                      onClose?.();
                      openAdmin();
                    }}
                    icon={RiShieldUserLine}
                  >
                    Admin
                  </NavRow>
                )}
                <NavRow
                  onClick={() => setSignOutOpen(true)}
                  icon={RiLogoutBoxRLine}
                >
                  Sign out
                </NavRow>
              </>
            )}
          </nav>
        </div>

        <div className="shrink-0 border-t border-separator-border px-3 pb-3 pt-2">
          <div className="flex items-center gap-2.5 px-1 py-1.5">
            <Avatar
              name={user?.firstName ?? "?"}
              seed={user?.email}
              size={30}
            />
            <div className="min-w-0 flex-1">
              <div className="truncate text-body-2-medium text-text-primary">
                Howdy! {user?.firstName}
              </div>
              <div className="truncate text-body-2-regular text-xs! text-text-tertiary">
                {user?.email}
              </div>
            </div>
          </div>
        </div>
      </aside>
      {signOutOpen && createPortal(
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSignOutOpen(false);
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Sign out?"
            className="w-full max-w-sm rounded-2xl border border-border-button-default bg-background-primary-default p-5 shadow-xl"
          >
            <h2 className="text-title-3-semibold text-text-primary">
              Sign out?
            </h2>
            <p className="mt-1.5 text-body-2-regular text-text-secondary">
              You will need to sign in again to access your mail.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setSignOutOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  setSignOutOpen(false);
                  void handleLogout();
                }}
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
