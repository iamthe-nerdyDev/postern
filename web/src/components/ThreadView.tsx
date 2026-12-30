import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiArchiveLine,
  RiInboxUnarchiveLine,
  RiStarFill,
  RiStarLine,
  RiPriceTag3Line,
  RiSparklingLine,
  RiUserAddLine,
  RiCheckLine,
  RiAddLine,
  RiCloseLine,
  RiMore2Line,
  RiAttachmentLine,
  RiDownloadLine,
  RiDeleteBin6Line,
  RiReplyLine,
  RiReplyAllLine,
  RiShareForwardLine,
} from "@remixicon/react";
import {
  api,
  ApiError,
  type MailCategory,
  type Message,
  type ThreadSummary,
} from "../lib/api";
import { queryKeys } from "../lib/query";
import { EmailViewer } from "./EmailViewer";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Input,
  Select,
  Skeleton,
  type Tone,
} from "./ui";
import { Composer } from "./Composer";
import { useSettings } from "../context/SettingsModal";
import { useLabels } from "../context/LabelsContext";
import { useAiStatus } from "../context/AiStatusContext";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { LABEL_COLORS, labelColor } from "../lib/labels";
import { cx } from "@/utils/cx";
import { useMediaQuery } from "../lib/useMediaQuery";

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const CATEGORY_META: Record<MailCategory, { label: string; tone: Tone }> = {
  primary: { label: "Primary", tone: "neutral" },
  important: { label: "Important", tone: "accent" },
  social: { label: "Social", tone: "testnet" },
  promotions: { label: "Promotions", tone: "warn" },
  spam: { label: "Spam", tone: "bad" },
};

export function ThreadView({
  threadId,
  embedded = false,
  onClose,
}: {
  threadId: string;
  embedded?: boolean;
  onClose?: () => void;
}) {
  const queryClient = useQueryClient();
  const { openSettings } = useSettings();
  const { labels, createLabel } = useLabels();
  const { status: aiStatus } = useAiStatus();
  const { user } = useAuth();
  const toast = useToast();
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const isTablet = useMediaQuery("(min-width: 768px)");

  const threadQuery = useQuery({
    queryKey: queryKeys.thread(threadId),
    queryFn: () => api.thread(threadId),
    enabled: Boolean(threadId),
    staleTime: 30_000,
  });
  const messagesQuery = useQuery({
    queryKey: queryKeys.messages(threadId),
    queryFn: async () => (await api.messages(threadId)).messages,
    enabled: Boolean(threadId),
    staleTime: 15_000,
  });
  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });

  const thread = (threadQuery.data ?? null) as ThreadSummary | null;
  const messages = (messagesQuery.data ?? []) as Message[];
  const mailbox =
    mailboxesQuery.data?.find((mb) => mb.id === thread?.mailboxId) ?? null;
  const loading =
    threadQuery.isPending || (Boolean(thread) && messagesQuery.isPending);
  const notFound = threadQuery.isError;

  const [composeMode, setComposeMode] = useState<
    "reply" | "reply-all" | "forward" | null
  >(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const [labelOpen, setLabelOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState("");
  const [newLabelColor, setNewLabelColor] = useState("blue");
  const [creatingLabel, setCreatingLabel] = useState(false);
  const labelMenuRef = useRef<HTMLDivElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!labelOpen && !moreOpen) return;
    function onDocDown(e: MouseEvent) {
      if (labelOpen && !labelMenuRef.current?.contains(e.target as Node))
        setLabelOpen(false);
      if (moreOpen && !moreMenuRef.current?.contains(e.target as Node))
        setMoreOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLabelOpen(false);
        setMoreOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [labelOpen, moreOpen]);

  useEffect(() => {
    if (!messagesQuery.isSuccess || !thread) return;
    if (!thread.isRead) {
      queryClient.setQueryData<ThreadSummary>(
        queryKeys.thread(threadId),
        (prev) => (prev ? { ...prev, isRead: true } : prev),
      );
      queryClient.setQueryData<ThreadSummary[]>(
        queryKeys.threads(thread.mailboxId),
        (prev) =>
          prev?.map((t) => (t.id === threadId ? { ...t, isRead: true } : t)),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
    }
  }, [messagesQuery.isSuccess, thread, threadId, queryClient]);

  const lastMessage = messages[messages.length - 1];
  const threadLabels = useMemo(
    () => labels.filter((l) => (thread?.labelIds ?? []).includes(l.id)),
    [labels, thread?.labelIds],
  );

  const incomingSender = useMemo(() => {
    const incoming = [...messages].reverse().find((m) => m.direction === "in");
    return incoming?.from ?? null;
  }, [messages]);

  function updateThreadCaches(nextThread: Partial<ThreadSummary>) {
    if (!thread) return;
    queryClient.setQueryData<ThreadSummary>(
      queryKeys.thread(thread.id),
      (prev) => (prev ? { ...prev, ...nextThread } : prev),
    );
    queryClient.setQueryData<ThreadSummary[]>(
      queryKeys.threads(thread.mailboxId),
      (prev) =>
        prev?.map((t) => (t.id === thread.id ? { ...t, ...nextThread } : t)),
    );
  }

  async function patchState(
    patch: Parameters<typeof api.updateThreadState>[1],
    actionKey: string,
  ): Promise<boolean> {
    if (!thread) return false;
    setBusyAction(actionKey);
    try {
      const next = await api.updateThreadState(thread.id, patch);
      updateThreadCaches(next);
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      return true;
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not update thread",
      );
      return false;
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleArchive() {
    if (!thread) return;
    const next = !thread.isArchived;
    if (await patchState({ isArchived: next }, "archive")) {
      toast.success(
        next ? "Conversation archived." : "Conversation moved back to inbox.",
      );
      onClose?.();
    }
  }

  async function moveToTrash() {
    if (!thread) return;
    if (await patchState({ isTrashed: true }, "trash")) {
      toast.success("Conversation moved to Trash.");
      onClose?.();
    }
  }

  async function restoreFromTrash() {
    if (!thread) return;
    if (await patchState({ isTrashed: false }, "trash")) {
      toast.success("Conversation restored to inbox.");
      onClose?.();
    }
  }

  async function deleteForever() {
    if (!thread) return;
    const ok = window.confirm(
      "Delete this conversation permanently? This cannot be undone.",
    );
    if (!ok) return;
    setBusyAction("delete");
    try {
      await api.deleteThread(thread.id);
      queryClient.removeQueries({ queryKey: queryKeys.thread(thread.id) });
      queryClient.removeQueries({ queryKey: queryKeys.messages(thread.id) });
      queryClient.setQueryData<ThreadSummary[]>(
        queryKeys.threads(thread.mailboxId),
        (prev) => prev?.filter((t) => t.id !== thread.id),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      void queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
      toast.success("Conversation deleted forever.");
      onClose?.();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete thread",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function toggleLabel(labelId: string) {
    if (!thread) return;
    const current = thread.labelIds ?? [];
    const next = current.includes(labelId)
      ? current.filter((id) => id !== labelId)
      : [...current, labelId];
    await patchState({ labelIds: next }, "labels");
  }

  async function addNewLabel() {
    const name = newLabelName.trim();
    if (!name) return;
    setCreatingLabel(true);
    try {
      const created = await createLabel(name, newLabelColor);
      if (thread) {
        const next = [...new Set([...(thread.labelIds ?? []), created.id])];
        await patchState({ labelIds: next }, "labels");
      }
      setNewLabelName("");
      setNewLabelColor("blue");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not create label",
      );
    } finally {
      setCreatingLabel(false);
    }
  }

  async function setCategory(value: string) {
    if (!thread) return;
    setBusyAction("category");
    try {
      const res = await api.setThreadCategory(
        thread.id,
        value === "__auto" ? null : (value as MailCategory),
      );
      updateThreadCaches({
        category: res.category,
        categorySource: res.categorySource,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not change category",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function classifyWithAi() {
    if (!thread) return;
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
    setBusyAction("classify");
    try {
      const res = await api.aiClassifyThread(thread.id);
      updateThreadCaches({ category: res.category, categorySource: "ai" });
      toast.success(
        `AI sorted this thread as ${CATEGORY_META[res.category].label}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not classify with AI",
      );
    } finally {
      setBusyAction(null);
    }
  }

  async function saveSenderAsContact() {
    if (!incomingSender) return;
    setBusyAction("contact");
    try {
      await api.createContact({
        name: incomingSender.name || incomingSender.address.split("@")[0],
        email: incomingSender.address,
      });
      await queryClient.invalidateQueries({ queryKey: ["contacts"] });
      toast.success(
        `${incomingSender.name || incomingSender.address} was added to Contacts.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not add this sender to Contacts",
      );
    } finally {
      setBusyAction(null);
    }
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-24 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    );
  }

  if (notFound || !thread) {
    return (
      <Empty illustration="search" title="Thread not found">
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="h-10 text-body-medium text-accent-600 hover:underline"
          >
            Back to inbox
          </button>
        ) : null}
      </Empty>
    );
  }

  const category = (thread.category ?? "primary") as MailCategory;
  const isTrashed = Boolean(thread.isTrashed);

  return (
    <div
      className={cx(
        "flex flex-col gap-3 pb-4 relative",
        (isDesktop || isTablet) && "min-h-0",
      )}
    >
      {embedded && onClose && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close message"
            title="Close message"
            className="flex size-9 items-center justify-center rounded-full text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
          >
            <RiCloseLine className="size-4" aria-hidden />
          </button>
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="min-w-0 break-words text-title-3-semibold text-text-primary sm:text-title-2-semibold mb-1.5 leading-6!">
          {thread.subject || "(no subject)"}
        </h1>

        {threadLabels.length > 0 && (
          <div className="flex flex-wrap items-center gap-1">
            {threadLabels.map((l) => (
              <span
                key={l.id}
                className={cx(
                  "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-caption-1-medium",
                  labelColor(l.color).chip,
                )}
              >
                <RiPriceTag3Line className="size-2.5" aria-hidden />
                {l.name}
              </span>
            ))}
          </div>
        )}

        {isTrashed ? (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:gap-1.5">
            <button
              type="button"
              onClick={restoreFromTrash}
              disabled={busyAction === "trash"}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:opacity-50 sm:h-9 sm:w-auto lg:h-8 lg:px-2.5"
            >
              <RiInboxUnarchiveLine className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">Restore</span>
            </button>
            <button
              type="button"
              onClick={deleteForever}
              disabled={busyAction === "delete"}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium text-status-rose-text transition-colors hover:bg-status-rose-background disabled:opacity-50 sm:h-9 sm:w-auto lg:h-8 lg:px-2.5"
            >
              <RiDeleteBin6Line className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">Delete forever</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2 lg:flex lg:flex-wrap lg:items-center lg:gap-1.5">
            <button
              type="button"
              onClick={() =>
                patchState({ isStarred: !thread.isStarred }, "star")
              }
              disabled={busyAction === "star"}
              className={cx(
                "flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium transition-colors hover:bg-background-secondary-hover lg:h-8 lg:w-auto lg:justify-start lg:px-2.5",
                thread.isStarred
                  ? "text-status-yellow-text"
                  : "text-text-secondary",
              )}
            >
              {thread.isStarred ? (
                <RiStarFill className="size-3.5 shrink-0" aria-hidden />
              ) : (
                <RiStarLine className="size-3.5 shrink-0" aria-hidden />
              )}
              <span className="truncate">
                {thread.isStarred ? "Starred" : "Star"}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleArchive}
              disabled={busyAction === "archive"}
              className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary lg:h-8 lg:w-auto lg:justify-start lg:px-2.5"
            >
              {thread.isArchived ? (
                <RiInboxUnarchiveLine
                  className="size-3.5 shrink-0"
                  aria-hidden
                />
              ) : (
                <RiArchiveLine className="size-3.5 shrink-0" aria-hidden />
              )}
              <span className="truncate">
                {thread.isArchived ? "Unarchive" : "Archive"}
              </span>
            </button>

            <div className="relative" ref={labelMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setLabelOpen((v) => !v);
                  setMoreOpen(false);
                }}
                aria-expanded={labelOpen}
                aria-haspopup="dialog"
                className={cx(
                  "flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium transition-colors hover:bg-background-secondary-hover hover:text-text-primary lg:h-8 lg:w-auto lg:justify-start lg:px-2.5",
                  labelOpen
                    ? "bg-background-secondary-default text-text-primary"
                    : "text-text-secondary",
                )}
              >
                <RiPriceTag3Line className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">Labels</span>
                {threadLabels.length > 0 && (
                  <span className="shrink-0 rounded bg-background-tertiary-default px-1 text-caption-1-medium tabular-nums">
                    {threadLabels.length}
                  </span>
                )}
              </button>

              {labelOpen && (
                <div
                  role="dialog"
                  aria-label="Apply labels"
                  className="absolute start-0 top-full z-30 mt-1.5 w-72 rounded-xl border border-border-button-default bg-background-primary-default p-2 shadow-lg max-md:fixed max-md:inset-x-4 max-md:top-20 max-md:z-50 max-md:mt-0 max-md:w-auto max-md:max-h-[70dvh] max-md:overflow-y-auto"
                >
                  <p className="px-1.5 pb-1.5 pt-1 text-caption-1-medium text-text-tertiary">
                    Put this email under
                  </p>
                  {labels.length === 0 ? null : (
                    <ul className="max-h-52 overflow-y-auto">
                      {labels.map((l) => {
                        const checked = (thread.labelIds ?? []).includes(l.id);
                        return (
                          <li key={l.id}>
                            <button
                              type="button"
                              role="menuitemcheckbox"
                              aria-checked={checked}
                              onClick={() => toggleLabel(l.id)}
                              className="flex min-h-9 w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-body-medium text-text-primary hover:bg-background-secondary-hover sm:min-h-0"
                            >
                              <span
                                className={cx(
                                  "flex size-4 shrink-0 items-center justify-center rounded border",
                                  checked
                                    ? "border-accent-600 bg-accent-600 text-background-primary-default"
                                    : "border-border-button-default",
                                )}
                              >
                                {checked && (
                                  <RiCheckLine className="size-3" aria-hidden />
                                )}
                              </span>
                              <span
                                className={cx(
                                  "size-2 rounded-full",
                                  labelColor(l.color).dot,
                                )}
                              />
                              <span className="min-w-0 flex-1 truncate">
                                {l.name}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}

                  <div className="border-t border-separator-border pt-2 pb-1">
                    <div className="flex items-center gap-1.5">
                      <Input
                        value={newLabelName}
                        onChange={(e) => setNewLabelName(e.target.value)}
                        placeholder="New label name"
                        className="h-10 flex-1 sm:h-8"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addNewLabel();
                          }
                        }}
                      />
                      <Button
                        size="small"
                        leadingIcon={RiAddLine}
                        loading={creatingLabel}
                        onClick={addNewLabel}
                        disabled={!newLabelName.trim()}
                        className="h-10 sm:h-auto"
                      >
                        Add
                      </Button>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 px-0.5">
                      {LABEL_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={c.label}
                          aria-pressed={newLabelColor === c.id}
                          onClick={() => setNewLabelColor(c.id)}
                          className={cx(
                            "size-5 rounded-full outline-none ring-offset-2 ring-offset-background-primary-default sm:size-4",
                            c.dot,
                            newLabelColor === c.id &&
                              "ring-2 ring-border-focus-ring",
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={moveToTrash}
              disabled={busyAction === "trash"}
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-button-default px-2.5 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-status-rose-text disabled:opacity-50 lg:flex"
            >
              <RiDeleteBin6Line className="size-3.5" aria-hidden />
              Trash
            </button>

            <div className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-button-default ps-2.5 text-body-2-medium text-text-secondary lg:flex">
              <span className="text-text-tertiary">Category</span>
              <Select
                aria-label="Thread category"
                value={thread.categorySource ? category : "__auto"}
                onChange={(e) => setCategory(e.target.value)}
                disabled={busyAction === "category"}
                wrapperClassName="w-auto"
                className="h-7 w-auto border-0 bg-transparent pe-6 ps-1 text-body-2-medium shadow-none"
              >
                <option value="__auto">Auto</option>
                <option value="primary">Primary</option>
                <option value="important">Important</option>
                <option value="social">Social</option>
                <option value="promotions">Promotions</option>
                <option value="spam">Spam</option>
              </Select>
            </div>

            <button
              type="button"
              onClick={classifyWithAi}
              disabled={busyAction === "classify"}
              className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-button-default px-2.5 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:opacity-50 lg:flex"
            >
              <RiSparklingLine
                className={cx(
                  "size-3.5",
                  busyAction === "classify" && "animate-pulse",
                )}
                aria-hidden
              />
              {busyAction === "classify" ? "Sorting…" : "Classify with AI"}
            </button>

            {incomingSender && (
              <button
                type="button"
                onClick={saveSenderAsContact}
                disabled={busyAction === "contact"}
                className="hidden h-8 items-center gap-1.5 rounded-lg border border-border-button-default px-2.5 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary disabled:opacity-50 lg:flex"
              >
                <RiUserAddLine className="size-3.5" aria-hidden />
                Add sender to contacts
              </button>
            )}

            <div className="relative min-w-0 lg:hidden" ref={moreMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen((v) => !v);
                  setLabelOpen(false);
                }}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className="flex h-10 w-full min-w-0 items-center justify-center gap-1.5 rounded-lg border border-border-button-default px-3 text-body-2-medium text-text-secondary transition-colors hover:bg-background-secondary-hover hover:text-text-primary"
              >
                <RiMore2Line className="size-4 shrink-0" aria-hidden />
                <span className="truncate">More</span>
              </button>
              {moreOpen && (
                <div
                  role="menu"
                  aria-label="More thread actions"
                  className="absolute end-0 top-full z-40 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-xl border border-border-button-default bg-background-primary-default p-2 shadow-lg max-md:fixed max-md:inset-x-4 max-md:top-20 max-md:z-50 max-md:mt-0 max-md:w-auto max-md:max-w-none max-md:max-h-[70dvh] max-md:overflow-y-auto"
                >
                  <p className="px-1.5 pb-1.5 pt-1 text-caption-1-medium text-text-tertiary">
                    Category
                  </p>
                  <Select
                    aria-label="Thread category"
                    value={thread.categorySource ? category : "__auto"}
                    onChange={(e) => setCategory(e.target.value)}
                    disabled={busyAction === "category"}
                    className="h-9 w-full"
                  >
                    <option value="__auto">Auto</option>
                    <option value="primary">Primary</option>
                    <option value="important">Important</option>
                    <option value="social">Social</option>
                    <option value="promotions">Promotions</option>
                    <option value="spam">Spam</option>
                  </Select>

                  <div className="flex flex-col border-t border-separator-border pt-1.25">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreOpen(false);
                        classifyWithAi();
                      }}
                      disabled={busyAction === "classify"}
                      className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-body-medium text-text-primary hover:bg-background-secondary-hover disabled:opacity-50"
                    >
                      <RiSparklingLine
                        className={cx(
                          "size-4",
                          busyAction === "classify" && "animate-pulse",
                        )}
                        aria-hidden
                      />
                      {busyAction === "classify"
                        ? "Sorting…"
                        : "Classify with AI"}
                    </button>
                    {incomingSender && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setMoreOpen(false);
                          saveSenderAsContact();
                        }}
                        disabled={busyAction === "contact"}
                        className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-body-medium text-text-primary hover:bg-background-secondary-hover disabled:opacity-50"
                      >
                        <RiUserAddLine className="size-4" aria-hidden />
                        Add sender to contacts
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreOpen(false);
                        void moveToTrash();
                      }}
                      disabled={busyAction === "trash"}
                      className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-start text-body-medium text-status-rose-text hover:bg-background-secondary-hover disabled:opacity-50"
                    >
                      <RiDeleteBin6Line className="size-4" aria-hidden />
                      Move to trash
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {messages.map((m) => (
        <article
          key={m.id}
          className="overflow-hidden rounded-xl border border-border-button-default bg-background-primary-default"
        >
          <div className="flex min-w-0 items-start gap-2.5 border-b border-separator-border px-3 py-3 sm:gap-3 sm:px-4">
            <Avatar
              name={m.from.name || m.from.address}
              seed={m.from.address}
              size={34}
            />
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                <span className="min-w-0 max-w-full break-words text-body-medium text-text-primary">
                  {m.from.name || m.from.address}
                </span>
                {m.direction === "out" && <Badge tone="accent">Sent</Badge>}
                {m.recipientRole === "cc" && (
                  <Badge tone="warn">You were CC'd</Badge>
                )}
                {m.status === "bounced" && <Badge tone="bad">Bounced</Badge>}
                <span className="ms-auto shrink-0 text-caption-1-medium text-text-tertiary sm:text-body-2-regular">
                  {formatDateTime(m.occurredAt)}
                </span>
              </div>
              <div className="mt-1 break-all text-caption-1-medium text-text-tertiary sm:text-body-2-regular">
                {m.from.address}
              </div>
              <div className="mt-0.5 break-words text-caption-1-medium text-text-tertiary sm:text-body-2-regular">
                to {m.to.map((a) => a.address).join(", ") || "—"}
                {m.cc.length > 0 &&
                  ` · cc ${m.cc.map((a) => a.address).join(", ")}`}
              </div>
            </div>
          </div>

          <div className="px-3 py-3 sm:px-4 sm:py-4">
            <EmailViewer
              html={m.html}
              text={m.text}
              messageId={m.id}
              attachments={m.attachments}
            />

            {m.attachments?.some((a) => !a.isInline && !a.contentId) && (
              <div className="mt-4 border-t border-separator-border pt-3">
                <p className="mb-1.5 text-body-2-medium text-text-tertiary">
                  Attachments
                </p>
                <ul className="flex flex-col gap-1.5">
                  {m.attachments
                    .filter((a) => !a.isInline && !a.contentId)
                    .map((a) => (
                      <li key={a.id}>
                        <a
                          href={`/api/attachments/${encodeURIComponent(m.id)}/${encodeURIComponent(a.id)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex min-h-11 items-center gap-2.5 rounded-lg border border-border-button-default bg-background-primary-default px-3 py-2 text-body-2-medium text-text-primary transition-colors hover:bg-background-secondary-hover"
                        >
                          <RiAttachmentLine
                            className="size-4 shrink-0 text-foreground-icon-tertiary"
                            aria-hidden
                          />
                          <span className="min-w-0 flex-1 truncate">
                            {a.filename}
                          </span>
                          <span className="shrink-0 text-caption-1-medium tabular-nums text-text-tertiary">
                            {formatBytes(a.size)}
                          </span>
                          <RiDownloadLine
                            className="size-4 shrink-0 text-foreground-icon-tertiary"
                            aria-hidden
                          />
                        </a>
                      </li>
                    ))}
                </ul>
              </div>
            )}
          </div>
        </article>
      ))}

      {!isTrashed && mailbox && thread && (
        <div
          className={cx(
            "flex gap-2 absolute -bottom-px left-1/2 -translate-x-1/2 z-40",
          )}
        >
          <Button
            size="small"
            leadingIcon={RiReplyLine}
            onClick={() => setComposeMode("reply")}
            disabled={!mailbox}
            className="size-10 rounded-full"
            title="Reply"
          />
          <Button
            size="small"
            leadingIcon={RiReplyAllLine}
            onClick={() => setComposeMode("reply-all")}
            disabled={!mailbox}
            className="size-10 rounded-full"
            title="Reply all"
          />
          <Button
            size="small"
            leadingIcon={RiShareForwardLine}
            onClick={() => setComposeMode("forward")}
            disabled={!mailbox}
            className="size-10 rounded-full"
            title="Forward"
          />
        </div>
      )}

      {composeMode && mailbox && thread && (
        <Composer
          mailbox={mailbox}
          presetTo={
            composeMode === "forward"
              ? []
              : buildReplyTo(lastMessage, mailbox, composeMode === "reply-all")
          }
          presetSubject={
            composeMode === "forward"
              ? `Fwd: ${thread.subject || ""}`
              : thread.subject.startsWith("Re:") ||
                  thread.subject.startsWith("Fwd:")
                ? thread.subject
                : `Re: ${thread.subject}`
          }
          presetHtml={
            composeMode === "forward"
              ? buildForwardHtml(lastMessage)
              : undefined
          }
          replyToThreadId={composeMode === "forward" ? undefined : thread.id}
          onClose={() => setComposeMode(null)}
          onSent={() => setComposeMode(null)}
        />
      )}
    </div>
  );
}

function buildReplyTo(
  message: Message | undefined,
  mailbox: { address: string },
  replyAll = false,
): string[] {
  if (!message) return [];
  const self = mailbox.address.toLowerCase();
  const addresses: string[] = [];
  if (replyAll) {
    addresses.push(message.from.address);
    addresses.push(...message.to.map((a) => a.address));
    addresses.push(...message.cc.map((a) => a.address));
  } else {
    addresses.push(message.from.address);
  }
  return [...new Set(addresses.map((a) => a.toLowerCase()))].filter(
    (a) => a !== self,
  );
}

function buildForwardHtml(message: Message | undefined): string {
  if (!message) return "";
  const fromName = message.from.name ?? "";
  const from = fromName
    ? `${fromName} &lt;${message.from.address}&gt;`
    : `&lt;${message.from.address}&gt;`;
  const to = message.to.map((a) => `&lt;${a.address}&gt;`).join(", ");
  const cc =
    message.cc.length > 0
      ? `cc: ${message.cc.map((a) => `&lt;${a.address}&gt;`).join(", ")}<br>`
      : "";
  const date = new Date(message.occurredAt).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const body = message.html ?? message.text ?? "";
  return `
    <div style="font-family:system-ui,-apple-system,sans-serif;font-size:12px;color:#1f2937">
      <div style="white-space:pre-wrap">
        ---------- Forwarded message ----------
        From: ${from}
        Date: ${date}
        Subject: ${message.subject}
        To: ${to}
        ${cc}
        ${body}
      </div>
    </div>
  `;
}
