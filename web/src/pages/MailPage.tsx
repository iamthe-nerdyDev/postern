import { useEffect, useMemo, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiArchiveLine,
  RiDeleteBin6Line,
  RiInboxUnarchiveLine,
  RiMailLine,
  RiMailOpenLine,
  RiSearchLine,
  RiSparklingLine,
  RiStarFill,
  RiStarLine,
  RiPriceTag3Line,
  RiCloseLine,
  RiPencilLine,
} from "@remixicon/react";
import {
  api,
  ApiError,
  type Mailbox,
  type MailCategory,
  type ThreadSummary,
} from "../lib/api";
import { queryKeys } from "../lib/query";
import { useMediaQuery } from "../lib/useMediaQuery";
import { Sidebar } from "../components/Sidebar";
import { Spinner } from "../components/Spinner";
import { PullToRefresh } from "../components/PullToRefresh";
import { TopBar } from "../components/TopBar";
import {
  Avatar,
  Badge,
  Empty,
  Input,
  Skeleton,
  type Tone,
} from "../components/ui";
import { Composer } from "../components/Composer";
import { ThreadView } from "../components/ThreadView";
import {
  BulkActionBar,
  BulkActionButton,
  SelectionCheckbox,
} from "../components/Selection";
import { useSettings } from "../context/SettingsModal";
import { useLabels } from "../context/LabelsContext";
import { useAiStatus } from "../context/AiStatusContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useSidebar } from "../context/SidebarContext";
import { labelColor } from "../lib/labels";
import { cx } from "@/utils/cx";

function formatDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  }
  return d.toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

const VALID_CATEGORIES: MailCategory[] = [
  "primary",
  "important",
  "social",
  "promotions",
  "spam",
];

function isMailCategory(value: string | null): value is MailCategory {
  return Boolean(value && (VALID_CATEGORIES as string[]).includes(value));
}

function parseCategoryFilter(value: string | null): "all" | MailCategory {
  if (value === "all") return "all";
  return isMailCategory(value) ? value : "primary";
}

function displaySenders(
  participants: string[],
  mailboxAddress?: string,
  ownEmail?: string,
): string[] {
  const own = new Set(
    [mailboxAddress, ownEmail].filter(Boolean).map((a) => a!.toLowerCase()),
  );
  const others = participants.filter((p) => !own.has(p.toLowerCase()));
  const list = others.length > 0 ? others : participants;
  return list.length > 0 ? list : ["Unknown sender"];
}

const CATEGORY_META: Record<MailCategory, { label: string; tone: Tone }> = {
  primary: { label: "Primary", tone: "neutral" },
  important: { label: "Important", tone: "accent" },
  social: { label: "Social", tone: "testnet" },
  promotions: { label: "Promotions", tone: "warn" },
  spam: { label: "Spam", tone: "bad" },
};

export function MailPage() {
  const { threadId } = useParams<{ threadId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const isDesktopNav = useMediaQuery("(min-width: 1024px)");
  const { openSettings } = useSettings();
  const {
    collapsed: sidebarCollapsed,
    toggle: toggleSidebar,
    setCollapsed: setSidebarCollapsed,
  } = useSidebar();
  const { labels } = useLabels();
  const { status: aiStatus, refresh: refreshAi } = useAiStatus();
  const { user } = useAuth();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const mailboxParam = searchParams.get("mailbox");
  const labelFilter = searchParams.get("label");
  const categoryParam = searchParams.get("category");
  const isTrash =
    location.pathname === "/trash" ||
    (Boolean(threadId) && searchParams.get("from") === "trash");
  const isArchivedView =
    location.pathname === "/archived" ||
    (Boolean(threadId) && searchParams.get("from") === "archived");
  const isStarredView =
    location.pathname === "/starred" ||
    (Boolean(threadId) && searchParams.get("from") === "starred");
  const isSentView =
    location.pathname === "/sent" ||
    (Boolean(threadId) && searchParams.get("from") === "sent");
  const category: "all" | MailCategory =
    isTrash || isArchivedView || isStarredView || isSentView
      ? "all"
      : parseCategoryFilter(categoryParam);

  const [composing, setComposing] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<string | null>(null);

  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const mailboxes: Mailbox[] = mailboxesQuery.data ?? [];

  const selectedThreadQuery = useQuery({
    queryKey: queryKeys.thread(threadId ?? ""),
    queryFn: () => api.thread(threadId!),
    enabled: Boolean(threadId),
    staleTime: 30_000,
  });

  const activeMailboxId = useMemo(() => {
    const byParam = mailboxParam
      ? mailboxes.find((m) => m.id === mailboxParam)
      : undefined;
    if (byParam) return byParam.id;
    const byThread = selectedThreadQuery.data?.mailboxId
      ? mailboxes.find((m) => m.id === selectedThreadQuery.data!.mailboxId)
      : undefined;
    if (byThread) return byThread.id;
    return mailboxes[0]?.id ?? null;
  }, [mailboxParam, mailboxes, selectedThreadQuery.data?.mailboxId]);

  const active = mailboxes.find((m) => m.id === activeMailboxId) ?? null;
  const showList = !threadId || isDesktop;

  const threadsQuery = useQuery({
    queryKey: queryKeys.threads(activeMailboxId ?? undefined),
    queryFn: async () => (await api.threads(activeMailboxId!)).threads,
    enabled: Boolean(activeMailboxId) && showList,
    staleTime: 30_000,
  });
  const threads: ThreadSummary[] = threadsQuery.data ?? [];
  const loading =
    mailboxesQuery.isPending ||
    (Boolean(activeMailboxId) && showList && threadsQuery.isPending);

  const activeLabel =
    !isTrash && !isArchivedView && !isStarredView && !isSentView && labelFilter
      ? labels.find((l) => l.id === labelFilter)
      : undefined;

  const visibleThreads = useMemo(
    () =>
      threads.filter((t) => {
        if (isTrash) {
          if (!t.isTrashed) return false;
        } else if (isSentView) {
          if (t.isTrashed || t.isArchived || t.lastDirection !== "out")
            return false;
        } else if (isStarredView) {
          if (!t.isStarred || t.isTrashed) return false;
        } else if (isArchivedView) {
          if (!t.isArchived || t.isTrashed) return false;
        } else {
          if (t.isTrashed || t.isArchived) return false;
          if (activeLabel && !(t.labelIds ?? []).includes(activeLabel.id))
            return false;
          if (category !== "all" && t.lastDirection === "out") return false;
          if (
            !activeLabel &&
            category !== "all" &&
            (t.category ?? "primary") !== category
          ) {
            return false;
          }
        }
        if (!query.trim()) return true;
        const q = query.toLowerCase();
        return (
          t.subject.toLowerCase().includes(q) ||
          t.snippet.toLowerCase().includes(q) ||
          t.participants.some((p) => p.toLowerCase().includes(q))
        );
      }),
    [
      threads,
      activeLabel,
      category,
      query,
      isTrash,
      isSentView,
      isStarredView,
      isArchivedView,
    ],
  );

  const selectedVisible = useMemo(
    () => visibleThreads.filter((t) => selectedIds.has(t.id)),
    [visibleThreads, selectedIds],
  );
  const selectedCount = selectedVisible.length;
  const allSelected =
    visibleThreads.length > 0 && selectedCount === visibleThreads.length;
  const someSelected = selectedCount > 0 && !allSelected;
  const selectedAllRead =
    selectedCount > 0 && selectedVisible.every((t) => t.isRead);
  const selectedAllStarred =
    selectedCount > 0 && selectedVisible.every((t) => t.isStarred);
  const viewKey = `${
    isTrash
      ? "trash"
      : isArchivedView
        ? "archived"
        : isStarredView
          ? "starred"
          : isSentView
            ? "sent"
            : "mail"
  }|${activeMailboxId ?? ""}|${activeLabel?.id ?? ""}|${category}`;

  const listIsEmpty = !loading && visibleThreads.length === 0 && !threadId;
  const showCategoryFilter =
    !activeLabel &&
    !isTrash &&
    !isArchivedView &&
    !isStarredView &&
    !isSentView &&
    category !== "primary";

  useEffect(() => {
    setQuery("");
  }, [activeMailboxId]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activeMailboxId, viewKey, query]);

  useEffect(() => {
    function onTourSidebar(e: Event) {
      const detail = (e as CustomEvent<{ open?: boolean }>).detail;
      setMobileNav(Boolean(detail?.open));
    }
    window.addEventListener("postern:tour-sidebar", onTourSidebar);
    return () =>
      window.removeEventListener("postern:tour-sidebar", onTourSidebar);
  }, []);

  function updateParams(
    mutator: (params: URLSearchParams) => void,
    replace = true,
  ) {
    const next = new URLSearchParams(searchParams);
    mutator(next);
    setSearchParams(next, { replace });
  }

  function clearLabelFilter() {
    updateParams((p) => p.delete("label"));
  }

  function clearCategory() {
    updateParams((p) => p.delete("category"));
  }

  async function sortWithAi() {
    if (!active) return;
    if (!aiStatus.configured) {
      if (user?.role === "owner") {
        toast.error(
          "AI is not configured yet. Connect an OpenAI-compatible provider in Settings.",
          {
            action: {
              label: "Open AI settings",
              onClick: () => openSettings("ai"),
            },
          },
        );
      } else {
        toast.error(
          "AI is not configured. Ask a workspace owner to connect a provider in Settings → AI.",
        );
      }
      return;
    }
    setSorting(true);
    try {
      const r = await api.aiSort(active.id);
      await refreshAi();
      await queryClient.invalidateQueries({
        queryKey: queryKeys.threads(active.id),
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      toast.success(
        r.total === 0
          ? "Everything is already sorted."
          : `Sorted ${r.classified} of ${r.total} conversation${r.total === 1 ? "" : "s"}${r.failed ? ` (${r.failed} failed)` : ""}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not sort with AI.",
      );
    } finally {
      setSorting(false);
    }
  }

  function clearSelection() {
    setSelectedIds(new Set());
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleSelectAll() {
    if (allSelected) {
      clearSelection();
    } else {
      setSelectedIds(new Set(visibleThreads.map((t) => t.id)));
    }
  }

  function patchThreadCaches(
    ids: string[],
    patch: Partial<ThreadSummary>,
    activeMailboxId: string,
  ) {
    const idSet = new Set(ids);
    queryClient.setQueryData<ThreadSummary[]>(
      queryKeys.threads(activeMailboxId),
      (prev) => prev?.map((t) => (idSet.has(t.id) ? { ...t, ...patch } : t)),
    );
    for (const id of ids) {
      queryClient.setQueryData<ThreadSummary>(queryKeys.thread(id), (prev) =>
        prev ? { ...prev, ...patch } : prev,
      );
    }
  }

  async function runBulkPatch(
    patch: Parameters<typeof api.bulkUpdateThreadState>[1],
    successMessage: string,
    actionKey: string,
  ) {
    if (!activeMailboxId || selectedVisible.length === 0) return;
    const ids = selectedVisible.map((t) => t.id);
    const listKey = queryKeys.threads(activeMailboxId);
    const previousList = queryClient.getQueryData<ThreadSummary[]>(listKey);
    const previousSingles = ids.map(
      (id) =>
        [
          id,
          queryClient.getQueryData<ThreadSummary>(queryKeys.thread(id)),
        ] as const,
    );

    setBulkBusy(actionKey);
    patchThreadCaches(ids, patch, activeMailboxId);
    try {
      await api.bulkUpdateThreadState(ids, patch);
      clearSelection();
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      toast.success(successMessage);
    } catch (err) {
      queryClient.setQueryData(listKey, previousList);
      for (const [id, previous] of previousSingles) {
        if (previous) queryClient.setQueryData(queryKeys.thread(id), previous);
      }
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not update conversations",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  async function runBulkDelete() {
    if (!activeMailboxId || selectedVisible.length === 0) return;
    const ids = selectedVisible.map((t) => t.id);
    const confirmed = window.confirm(
      `Delete ${ids.length} conversation${ids.length === 1 ? "" : "s"} permanently? This cannot be undone.`,
    );
    if (!confirmed) return;

    const idSet = new Set(ids);
    const listKey = queryKeys.threads(activeMailboxId);
    const previousList = queryClient.getQueryData<ThreadSummary[]>(listKey);
    setBulkBusy("delete");
    queryClient.setQueryData<ThreadSummary[]>(listKey, (prev) =>
      prev?.filter((t) => !idSet.has(t.id)),
    );

    try {
      await api.bulkDeleteThreads(ids);
      for (const id of ids) {
        queryClient.removeQueries({ queryKey: queryKeys.thread(id) });
        queryClient.removeQueries({ queryKey: queryKeys.messages(id) });
      }
      clearSelection();
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
      if (threadId && idSet.has(threadId)) closeThread();
      toast.success(
        `Deleted ${ids.length} conversation${ids.length === 1 ? "" : "s"} forever.`,
      );
    } catch (err) {
      queryClient.setQueryData(listKey, previousList);
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not delete conversations",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  function openThread(t: ThreadSummary) {
    const params = new URLSearchParams(location.search);
    if (isTrash) params.set("from", "trash");
    else if (isArchivedView) params.set("from", "archived");
    else if (isStarredView) params.set("from", "starred");
    else if (isSentView) params.set("from", "sent");
    if (activeMailboxId) params.set("mailbox", activeMailboxId);
    const q = params.toString();
    navigate(`/t/${t.id}${q ? `?${q}` : ""}`);
  }

  function closeThread() {
    const params = new URLSearchParams(location.search);
    params.delete("from");
    if (activeMailboxId) params.set("mailbox", activeMailboxId);
    const q = params.toString();
    const base = isTrash
      ? "/trash"
      : isArchivedView
        ? "/archived"
        : isStarredView
          ? "/starred"
          : isSentView
            ? "/sent"
            : "/";
    navigate(`${base}${q ? `?${q}` : ""}`);
  }

  const desktopSidebar = (
    <Sidebar
      activeMailboxId={activeMailboxId ?? undefined}
      onOpenSettings={(section) => openSettings(section)}
      onCollapse={() => setSidebarCollapsed(true)}
      onCompose={() => setComposing(true)}
    />
  );
  const mobileSidebar = (
    <Sidebar
      activeMailboxId={activeMailboxId ?? undefined}
      onOpenSettings={(section) => openSettings(section)}
      onClose={() => setMobileNav(false)}
      onCompose={() => setComposing(true)}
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
          title={
            isTrash
              ? "Trash"
              : isArchivedView
                ? "Archived"
                : isStarredView
                  ? "Starred"
                  : isSentView
                    ? "Sent"
                    : "Inbox"
          }
          onMenu={() => {
            if (isDesktopNav) toggleSidebar();
            else setMobileNav(true);
          }}
          sidebarCollapsed={sidebarCollapsed}
        />

        <div className="flex min-h-0 flex-1">
          <section
            className={cx(
              "flex w-full min-w-0 flex-col bg-background-primary-default",
              listIsEmpty
                ? ""
                : "border-e border-separator-border md:w-[360px] md:shrink-0 lg:w-[380px] xl:w-[430px] 2xl:w-[460px]",
            )}
          >
            <div className="border-b border-separator-border">
              <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-3">
                {showCategoryFilter && (
                  <button
                    type="button"
                    onClick={clearCategory}
                    className="flex h-8 items-center gap-1.5 rounded-full border border-border-button-default px-3 text-body-2-medium text-text-primary hover:bg-background-secondary-hover"
                    title="Return to Primary"
                  >
                    {category === "all"
                      ? "All mail"
                      : CATEGORY_META[category].label}
                    <RiCloseLine
                      className="size-3.5 text-foreground-icon-tertiary"
                      aria-hidden
                    />
                  </button>
                )}
                {activeLabel && (
                  <button
                    type="button"
                    onClick={clearLabelFilter}
                    className="flex h-8 items-center gap-1.5 rounded-full border border-border-button-default px-3 text-body-2-medium text-text-primary hover:bg-background-secondary-hover"
                    title="Clear label filter"
                  >
                    <span
                      className={cx(
                        "size-2 rounded-full",
                        labelColor(activeLabel.color).dot,
                      )}
                    />
                    {activeLabel.name}
                    <RiCloseLine
                      className="size-3.5 text-foreground-icon-tertiary"
                      aria-hidden
                    />
                  </button>
                )}
                {!isTrash &&
                  !isArchivedView &&
                  !isStarredView &&
                  !isSentView && (
                    <button
                      type="button"
                      onClick={sortWithAi}
                      disabled={sorting || !active}
                      title={
                        aiStatus.configured
                          ? "Classify unlabeled threads with AI"
                          : "Configure AI in Settings"
                      }
                      className="ms-auto flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-border-button-default px-2 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:opacity-50"
                    >
                      <RiSparklingLine
                        className={cx("size-3.5", sorting && "animate-pulse")}
                        aria-hidden
                      />
                      {sorting ? "Sorting…" : "Sort with AI"}
                    </button>
                  )}
              </div>

              <div className="px-4 pb-3">
                <div className="relative w-full">
                  <RiSearchLine
                    className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary"
                    aria-hidden
                  />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search"
                    className="h-9 w-full ps-9"
                    data-tour="mail-search"
                  />
                </div>
              </div>
            </div>

            {!loading && visibleThreads.length > 0 && (
              <div className="flex shrink-0 items-center gap-2 border-b border-separator-border px-3 sm:px-4 py-2">
                <SelectionCheckbox
                  checked={allSelected}
                  indeterminate={someSelected}
                  onChange={toggleSelectAll}
                  label={
                    allSelected
                      ? "Deselect all conversations"
                      : "Select all conversations"
                  }
                  disabled={Boolean(bulkBusy)}
                />
                <span className="text-body-2-medium text-text-secondary">
                  {selectedCount > 0
                    ? `${selectedCount} of ${visibleThreads.length} selected`
                    : "Select all"}
                </span>
              </div>
            )}

            {selectedCount > 0 && (
              <BulkActionBar>
                {isTrash ? (
                  <>
                    <BulkActionButton
                      label="Restore"
                      icon={RiInboxUnarchiveLine}
                      onClick={() =>
                        void runBulkPatch(
                          { isTrashed: false },
                          `Restored ${selectedCount} conversation${selectedCount === 1 ? "" : "s"}.`,
                          "restore",
                        )
                      }
                      disabled={Boolean(bulkBusy)}
                      loading={bulkBusy === "restore"}
                    />
                    <BulkActionButton
                      label="Delete forever"
                      icon={RiDeleteBin6Line}
                      destructive
                      onClick={() => void runBulkDelete()}
                      disabled={Boolean(bulkBusy)}
                      loading={bulkBusy === "delete"}
                    />
                  </>
                ) : (
                  <>
                    <BulkActionButton
                      label={selectedAllRead ? "Mark unread" : "Mark read"}
                      icon={selectedAllRead ? RiMailLine : RiMailOpenLine}
                      onClick={() =>
                        void runBulkPatch(
                          { isRead: !selectedAllRead },
                          selectedAllRead
                            ? `Marked ${selectedCount} conversation${selectedCount === 1 ? "" : "s"} as unread.`
                            : `Marked ${selectedCount} conversation${selectedCount === 1 ? "" : "s"} as read.`,
                          "read",
                        )
                      }
                      disabled={Boolean(bulkBusy)}
                      loading={bulkBusy === "read"}
                    />
                    <BulkActionButton
                      label={selectedAllStarred ? "Unstar" : "Star"}
                      icon={selectedAllStarred ? RiStarLine : RiStarFill}
                      onClick={() =>
                        void runBulkPatch(
                          { isStarred: !selectedAllStarred },
                          selectedAllStarred
                            ? `Removed star from ${selectedCount} conversation${selectedCount === 1 ? "" : "s"}.`
                            : `Starred ${selectedCount} conversation${selectedCount === 1 ? "" : "s"}.`,
                          "star",
                        )
                      }
                      disabled={Boolean(bulkBusy)}
                      loading={bulkBusy === "star"}
                    />
                    {isArchivedView ? (
                      <BulkActionButton
                        label="Unarchive"
                        icon={RiInboxUnarchiveLine}
                        onClick={() =>
                          void runBulkPatch(
                            { isArchived: false },
                            `Unarchived ${selectedCount} conversation${selectedCount === 1 ? "" : "s"}.`,
                            "unarchive",
                          )
                        }
                        disabled={Boolean(bulkBusy)}
                        loading={bulkBusy === "unarchive"}
                      />
                    ) : (
                      <BulkActionButton
                        label="Archive"
                        icon={RiArchiveLine}
                        onClick={() =>
                          void runBulkPatch(
                            { isArchived: true },
                            `Archived ${selectedCount} conversation${selectedCount === 1 ? "" : "s"}.`,
                            "archive",
                          )
                        }
                        disabled={Boolean(bulkBusy)}
                        loading={bulkBusy === "archive"}
                      />
                    )}
                    <BulkActionButton
                      label="Move to trash"
                      icon={RiDeleteBin6Line}
                      onClick={() =>
                        void runBulkPatch(
                          { isTrashed: true },
                          `Moved ${selectedCount} conversation${selectedCount === 1 ? "" : "s"} to Trash.`,
                          "trash",
                        )
                      }
                      disabled={Boolean(bulkBusy)}
                      loading={bulkBusy === "trash"}
                    />
                  </>
                )}
              </BulkActionBar>
            )}

            <PullToRefresh
              disabled={!activeMailboxId}
              scrollClassName={
                listIsEmpty ? "flex items-center justify-center" : undefined
              }
              onRefresh={async () => {
                if (!activeMailboxId) return;
                await Promise.all([
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.threads(activeMailboxId),
                  }),
                  queryClient.invalidateQueries({
                    queryKey: queryKeys.mailboxes,
                  }),
                ]);
              }}
            >
              {loading ? (
                <div className="flex flex-col gap-2 p-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="flex gap-3 p-2">
                      <Skeleton className="size-8 rounded-full" />
                      <div className="flex-1 space-y-2">
                        <Skeleton className="h-3 w-1/2" />
                        <Skeleton className="h-3 w-3/4" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : visibleThreads.length === 0 ? (
                <Empty
                  illustration={
                    query
                      ? "search"
                      : isTrash
                        ? "trash"
                        : isArchivedView
                          ? "archive"
                          : isStarredView
                            ? "starred"
                            : isSentView
                              ? "search"
                              : activeLabel ||
                                  (category !== "all" && category !== "primary")
                                ? "search"
                                : "inbox"
                  }
                  title={
                    query
                      ? "Nothing matches search input"
                      : isTrash
                        ? "Nothing in trash"
                        : isArchivedView
                          ? "Nothing in archive"
                          : isStarredView
                            ? "Nothing in starred"
                            : isSentView
                              ? "Nothing in sent"
                              : activeLabel
                                ? `Nothing in "${activeLabel.name}"`
                                : category === "all"
                                  ? "No messages yet"
                                  : category === "primary"
                                    ? "Nothing in primary"
                                    : `Nothing in ${CATEGORY_META[category].label.toLowerCase()}`
                  }
                />
              ) : (
                <ul className="divide-y divide-separator-border">
                  {visibleThreads.map((t) => {
                    const threadLabels = labels.filter((l) =>
                      (t.labelIds ?? []).includes(l.id),
                    );
                    const senders = displaySenders(
                      t.participants,
                      active?.address,
                      user?.email,
                    );
                    const selected = threadId === t.id;
                    const checked = selectedIds.has(t.id);
                    const threadLabel = t.subject || "(no subject)";
                    return (
                      <li
                        key={t.id}
                        className={cx(
                          "flex items-stretch transition-colors hover:bg-background-secondary-default",
                          checked && "bg-background-secondary-default",
                          !t.isRead &&
                            !isTrash &&
                            !checked &&
                            "bg-background-secondary-default/50",
                          selected && "bg-background-secondary-default",
                        )}
                      >
                        <div className="flex shrink-0 items-start ps-3 pt-4 sm:ps-4">
                          <SelectionCheckbox
                            checked={checked}
                            onChange={() => toggleSelected(t.id)}
                            label={
                              checked
                                ? `Deselect conversation: ${threadLabel}`
                                : `Select conversation: ${threadLabel}`
                            }
                            disabled={Boolean(bulkBusy)}
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => openThread(t)}
                          aria-current={selected ? "true" : undefined}
                          className={cx(
                            "flex min-w-0 flex-1 gap-3 py-3 pe-4 ps-2.5 text-start transition-colors",
                          )}
                        >
                          <Avatar
                            name={senders[0] ?? t.subject}
                            seed={senders[0] ?? t.id}
                            size={32}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex min-w-0 items-baseline gap-2">
                              <span
                                className={cx(
                                  "min-w-0 truncate text-body-medium",
                                  t.isRead || isTrash
                                    ? "text-text-secondary"
                                    : "font-semibold text-text-primary",
                                )}
                              >
                                {senders[0]}
                                {senders.length > 1 && (
                                  <span className="hidden text-body-2-regular font-normal text-text-tertiary sm:inline">
                                    {`, ${senders[1]}`}
                                  </span>
                                )}
                              </span>
                              {t.isStarred && (
                                <RiStarFill
                                  className="size-3.5 shrink-0 text-status-yellow-text"
                                  aria-label="Starred"
                                />
                              )}
                              {!t.isRead && !isTrash && (
                                <span className="size-2 shrink-0 rounded-full bg-accent-600" />
                              )}
                              <span className="ms-auto shrink-0 text-body-2-regular text-text-tertiary">
                                {formatDate(t.lastMessageAt)}
                              </span>
                            </div>
                            <div
                              className={cx(
                                "truncate text-body-medium",
                                t.isRead || isTrash
                                  ? "text-text-secondary"
                                  : "text-text-primary",
                              )}
                            >
                              {t.subject || "(no subject)"}
                            </div>
                            <div className="truncate text-body-2-regular text-text-tertiary">
                              {t.snippet}
                            </div>
                            {(t.messageCount > 1 ||
                              threadLabels.length > 0) && (
                              <div className="mt-1.5 flex flex-wrap items-center gap-1">
                                {t.messageCount > 1 && (
                                  <Badge tone="neutral">
                                    {t.messageCount} messages
                                  </Badge>
                                )}
                                {threadLabels.map((l) => (
                                  <span
                                    key={l.id}
                                    className={cx(
                                      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-caption-1-medium",
                                      labelColor(l.color).chip,
                                    )}
                                  >
                                    <RiPriceTag3Line
                                      className="size-2.5"
                                      aria-hidden
                                    />
                                    {l.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </PullToRefresh>
          </section>

          {!listIsEmpty && (
            <section className="hidden min-w-0 flex-1 flex-col bg-background-full md:flex">
              {loading && !threadId ? (
                <div className="flex flex-1 items-center justify-center">
                  <Spinner />
                </div>
              ) : threadId ? (
                <PullToRefresh
                  onRefresh={async () => {
                    await Promise.all([
                      queryClient.invalidateQueries({
                        queryKey: queryKeys.thread(threadId),
                      }),
                      queryClient.invalidateQueries({
                        queryKey: queryKeys.messages(threadId),
                      }),
                      queryClient.invalidateQueries({
                        queryKey: queryKeys.mailboxes,
                      }),
                    ]);
                  }}
                >
                  <div className="mx-auto w-full max-w-3xl px-4 py-4 sm:px-6">
                    <ThreadView
                      threadId={threadId}
                      embedded
                      onClose={closeThread}
                    />
                  </div>
                </PullToRefresh>
              ) : (
                <div className="flex flex-1 items-center justify-center">
                  <Empty illustration="mail" title="Select a message" />
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      {composing && active && (
        <Composer
          mailbox={active}
          onClose={() => setComposing(false)}
          onSent={() => setComposing(false)}
        />
      )}
      {!isDesktopNav && (
        <button
          type="button"
          onClick={() => setComposing(true)}
          aria-label="Compose"
          data-tour="compose-button"
          className="fixed px-3.25 text-sm font-display gap-1.5 font-medium h-10 bottom-6 end-6 z-20 flex items-center justify-center rounded-full border border-border-button-default bg-background-primary-default shadow-xl text-text-primary hover:bg-background-secondary-hover focus-visible:ring-2 focus-visible:ring-border-focus-ring"
        >
          <RiPencilLine className="size-4" aria-hidden />
          Compose
        </button>
      )}
    </div>
  );
}
