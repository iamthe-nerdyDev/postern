import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import {
  RiArrowLeftLine,
  RiAttachmentLine,
  RiCloseCircleLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiErrorWarningFill,
  RiErrorWarningLine,
  RiRefreshLine,
} from "@remixicon/react";
import {
  api,
  ApiError,
  type ScheduledMessage,
  type ScheduledMessageDetail,
} from "../lib/api";
import { useToast } from "../context/ToastContext";
import { useAuth } from "../context/AuthContext";
import { queryKeys } from "../lib/query";
import { useMediaQuery } from "../lib/useMediaQuery";
import { AppShell } from "../components/AppShell";
import { Composer } from "../components/Composer";
import { PullToRefresh } from "../components/PullToRefresh";
import { EmailViewer } from "../components/EmailViewer";
import {
  BulkActionBar,
  BulkActionButton,
  SelectionCheckbox,
} from "../components/Selection";
import {
  Avatar,
  Badge,
  Button,
  Empty,
  Skeleton,
  type Tone,
} from "../components/ui";
import { resolveActiveMailbox } from "../lib/mailbox";
import { cx } from "@/utils/cx";

const STATUS_META: Record<
  ScheduledMessage["status"],
  { label: string; tone: Tone }
> = {
  scheduled: { label: "Scheduled", tone: "accent" },
  sending: { label: "Sending", tone: "warn" },
  sent: { label: "Sent", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString([], {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRowDate(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleString([], {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }
  return d.toLocaleString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function relativeWhen(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  const abs = Math.abs(ms);
  const mins = Math.round(abs / 60000);
  if (mins < 1) return ms >= 0 ? "in less than a minute" : "just now";
  if (mins < 60) return ms >= 0 ? `in ${mins} min` : `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return ms >= 0 ? `in ${hours} h` : `${hours} h ago`;
  const days = Math.round(hours / 24);
  return ms >= 0 ? `in ${days} d` : `${days} d ago`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function recipientsLabel(item: Pick<ScheduledMessage, "to">): string {
  if (item.to.length === 0) return "(no recipients)";
  const first = item.to[0];
  return item.to.length > 1 ? `${first} +${item.to.length - 1}` : first;
}

export function ScheduledPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const isDesktop = useMediaQuery("(min-width: 768px)");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [composing, setComposing] = useState(false);

  const scheduledQuery = useQuery({
    queryKey: queryKeys.scheduled,
    queryFn: async () => (await api.scheduled()).scheduled,
    staleTime: 15_000,
    refetchInterval: 20_000,
  });
  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const mailboxes = mailboxesQuery.data ?? [];
  const activeMailbox = resolveActiveMailbox(
    mailboxes,
    searchParams.get("mailbox"),
  );
  const allItems = scheduledQuery.data ?? [];
  const items = activeMailbox
    ? allItems.filter((item) => item.mailboxId === activeMailbox.id)
    : allItems;
  const loading = scheduledQuery.isPending || mailboxesQuery.isPending;
  const listIsEmpty = !loading && items.length === 0;
  const selectableItems = items.filter(
    (item) => item.status === "scheduled" || item.status === "failed",
  );
  const selectedItems = items.filter((item) => selectedIds.has(item.id));
  const selectedCount = selectedItems.length;
  const allSelected =
    selectableItems.length > 0 && selectedCount === selectableItems.length;
  const someSelected = selectedCount > 0 && !allSelected;
  const selectedAllFailed =
    selectedCount > 0 &&
    selectedItems.every((item) => item.status === "failed");
  const selectedAllScheduled =
    selectedCount > 0 &&
    selectedItems.every((item) => item.status === "scheduled");
  const bulkActionLabel = selectedAllFailed
    ? "Delete"
    : selectedAllScheduled
      ? "Unschedule"
      : "Remove";

  useEffect(() => {
    setSelectedIds(new Set());
  }, [activeMailbox?.id]);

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
    if (allSelected) clearSelection();
    else setSelectedIds(new Set(selectableItems.map((item) => item.id)));
  }

  const detailQuery = useQuery({
    queryKey: queryKeys.scheduledMessage(selectedId ?? ""),
    queryFn: () => api.scheduledMessage(selectedId!),
    enabled: Boolean(selectedId),
    staleTime: 10_000,
  });

  async function removeItem(item: ScheduledMessage | ScheduledMessageDetail) {
    setBusyId(item.id);
    try {
      await api.cancelScheduled(item.id);
      toast.success(
        item.status === "failed"
          ? `Deleted "${item.subject || "(no subject)"}".`
          : `Unscheduled "${item.subject || "(no subject)"}".`,
      );
      queryClient.setQueryData<ScheduledMessage[]>(
        queryKeys.scheduled,
        (prev = []) => prev.filter((s) => s.id !== item.id),
      );
      queryClient.removeQueries({
        queryKey: queryKeys.scheduledMessage(item.id),
      });
      setSelectedId(null);
      await queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : item.status === "failed"
            ? "Could not delete this message."
            : "Could not unschedule this message.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function retry(item: ScheduledMessage | ScheduledMessageDetail) {
    setBusyId(item.id);
    try {
      await api.retryScheduled(item.id);
      toast.success("Scheduled message queued for another attempt.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
      await queryClient.invalidateQueries({
        queryKey: queryKeys.scheduledMessage(item.id),
      });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not retry this message.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function removeSelectedItems() {
    if (selectedItems.length === 0) return;
    const ids = selectedItems.map((item) => item.id);
    const idSet = new Set(ids);
    const previous = queryClient.getQueryData<ScheduledMessage[]>(
      queryKeys.scheduled,
    );
    setBulkBusy(true);
    queryClient.setQueryData<ScheduledMessage[]>(
      queryKeys.scheduled,
      (prev = []) => prev.filter((item) => !idSet.has(item.id)),
    );
    try {
      const removed = await api.bulkRemoveScheduled(ids);
      for (const id of ids) {
        queryClient.removeQueries({
          queryKey: queryKeys.scheduledMessage(id),
        });
      }
      if (selectedId && idSet.has(selectedId)) setSelectedId(null);
      clearSelection();
      await queryClient.invalidateQueries({ queryKey: queryKeys.scheduled });
      toast.success(
        selectedAllFailed
          ? `Deleted ${removed} failed message${removed === 1 ? "" : "s"}.`
          : selectedAllScheduled
            ? `Unscheduled ${removed} message${removed === 1 ? "" : "s"}.`
            : `Removed ${removed} scheduled message${removed === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      queryClient.setQueryData(queryKeys.scheduled, previous);
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not remove scheduled messages.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <AppShell title="Scheduled" fill onCompose={() => setComposing(true)}>
      <div className="flex min-h-0 flex-1">
        <section
          className={cx(
            "flex min-h-0 w-full min-w-0 flex-col bg-background-primary-default",
            !listIsEmpty &&
              "md:w-[360px] md:shrink-0 md:border-e md:border-separator-border lg:w-[380px] xl:w-[430px] 2xl:w-[460px]",
            selectedId && !isDesktop && "hidden md:flex",
          )}
        >
          {!loading && selectableItems.length > 0 && (
            <div className="flex shrink-0 items-center gap-2 border-b border-separator-border px-3 sm:px-4 py-2 pt-3">
              <SelectionCheckbox
                checked={allSelected}
                indeterminate={someSelected}
                onChange={toggleSelectAll}
                label={
                  allSelected
                    ? "Deselect all scheduled messages"
                    : "Select all scheduled messages"
                }
                disabled={bulkBusy}
              />
              <span className="text-body-2-medium text-text-secondary">
                {selectedCount > 0
                  ? `${selectedCount} of ${selectableItems.length} selected`
                  : "Select all"}
              </span>
            </div>
          )}

          {selectedCount > 0 && (
            <BulkActionBar>
              <BulkActionButton
                label={bulkActionLabel}
                icon={RiDeleteBinLine}
                destructive
                onClick={() => void removeSelectedItems()}
                disabled={bulkBusy}
                loading={bulkBusy}
              />
            </BulkActionBar>
          )}

          <PullToRefresh
            disabled={!activeMailbox}
            onRefresh={async () => {
              await queryClient.invalidateQueries({
                queryKey: queryKeys.scheduled,
              });
              await queryClient.invalidateQueries({
                queryKey: queryKeys.mailboxes,
              });
            }}
          >
            {loading ? (
              <div className="flex flex-col gap-2 p-3">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="flex gap-3 p-2">
                    <Skeleton className="size-8 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-3 w-1/2" />
                      <Skeleton className="h-3 w-3/4" />
                    </div>
                  </div>
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="flex min-h-0 h-full items-center justify-center">
                <Empty illustration="scheduled" title="Nothing in scheduled" />
              </div>
            ) : (
              <ul className="divide-y divide-separator-border">
                {items.map((item) => {
                  const selected = selectedId === item.id;
                  const recipient = recipientsLabel(item);
                  const checked = selectedIds.has(item.id);
                  const selectable =
                    item.status === "scheduled" || item.status === "failed";
                  const label = item.subject || "(no subject)";
                  return (
                    <li
                      key={item.id}
                      className={cx(
                        "flex items-stretch transition-colors hover:bg-background-secondary-hover",
                        checked && "bg-background-secondary-default",
                        selected && "bg-background-secondary-default",
                      )}
                    >
                      <div className="flex shrink-0 items-start ps-3 pt-4 sm:ps-4">
                        <SelectionCheckbox
                          checked={checked}
                          onChange={() => toggleSelected(item.id)}
                          label={
                            checked
                              ? `Deselect scheduled message: ${label}`
                              : `Select scheduled message: ${label}`
                          }
                          disabled={bulkBusy || !selectable}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedId(item.id)}
                        aria-current={selected ? "true" : undefined}
                        className={cx(
                          "flex min-w-0 flex-1 gap-3 py-3 pe-4 ps-2.5 text-start transition-colors",
                        )}
                      >
                        <span className="relative shrink-0">
                          <Avatar
                            name={
                              item.to[0] ?? item.subject ?? "Scheduled message"
                            }
                            seed={item.to[0] ?? item.id}
                            size={32}
                          />
                          {item.status === "failed" && (
                            <span
                              role="img"
                              aria-label="Failed to send"
                              title="Failed to send"
                              className="absolute -bottom-0.5 -end-0.5 flex size-4 items-center justify-center rounded-full bg-background-primary-default"
                            >
                              <RiErrorWarningFill
                                className="size-4 text-status-rose-text"
                                aria-hidden
                              />
                            </span>
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-baseline gap-2">
                            <span className="min-w-0 flex-1 truncate text-body-medium text-text-primary">
                              {recipient}
                            </span>
                            <span className="shrink-0 text-body-2-regular text-text-tertiary">
                              {formatRowDate(item.scheduledAt)}
                            </span>
                          </div>
                          <div className="truncate text-body-medium text-text-primary">
                            {item.subject || "(no subject)"}
                          </div>
                          {item.preview && (
                            <div className="truncate text-body-2-regular text-text-tertiary">
                              {item.preview}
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
          <section
            className={cx(
              "min-h-0 min-w-0 flex-1 overflow-y-auto bg-background-full",
              selectedId ? "flex flex-col" : "hidden md:flex md:flex-col",
            )}
          >
            {!selectedId ? (
              <div className="flex flex-1 items-center justify-center">
                <Empty illustration="scheduled" title="Select a message" />
              </div>
            ) : detailQuery.isPending ? (
              <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-4 sm:px-6">
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-56 rounded-xl" />
              </div>
            ) : detailQuery.isError || !detailQuery.data ? (
              <div className="flex flex-1 items-center justify-center">
                <Empty
                  illustration="search"
                  title="Scheduled message not found"
                  action={
                    <Button
                      onClick={() => setSelectedId(null)}
                      leadingIcon={RiArrowLeftLine}
                    >
                      Back to scheduled
                    </Button>
                  }
                >
                  It may have been sent, cancelled, or removed already.
                </Empty>
              </div>
            ) : (
              <ScheduledDetail
                detail={detailQuery.data}
                senderEmail={detailQuery.data.from ?? user?.email}
                busy={busyId === detailQuery.data.id}
                onBack={() => setSelectedId(null)}
                onRemove={() => void removeItem(detailQuery.data)}
                onRetry={() => void retry(detailQuery.data)}
              />
            )}
          </section>
        )}
      </div>
      {composing && activeMailbox && (
        <Composer
          mailbox={activeMailbox}
          onClose={() => setComposing(false)}
          onSent={() => setComposing(false)}
        />
      )}
    </AppShell>
  );
}

function ScheduledDetail({
  detail,
  senderEmail,
  busy,
  onBack,
  onRemove,
  onRetry,
}: {
  detail: ScheduledMessageDetail;
  senderEmail?: string;
  busy: boolean;
  onBack: () => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const meta = STATUS_META[detail.status] ?? STATUS_META.scheduled;

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-4 sm:px-6">
      <div className="flex md:hidden mb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Close message"
          title="Close message"
          className="flex size-9 items-center justify-center rounded-full text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
        >
          <RiArrowLeftLine className="size-4" aria-hidden />
        </button>
      </div>

      <div className="hidden md:flex justify-end mb-3">
        <button
          type="button"
          onClick={onBack}
          aria-label="Close message"
          title="Close message"
          className="flex size-9 items-center justify-center rounded-full text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
        >
          <RiCloseLine className="size-4" aria-hidden />
        </button>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="min-w-0 text-title-2-semibold text-text-primary">
              {detail.subject || "(no subject)"}
            </h1>
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </div>
          <p className="mt-1 text-body-2-regular text-text-secondary">
            {detail.status === "sent" && detail.sentAt
              ? `Sent ${formatWhen(detail.sentAt)}`
              : `Scheduled for ${formatWhen(detail.scheduledAt)} · ${relativeWhen(detail.scheduledAt)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {detail.status === "scheduled" && (
            <Button
              variant="secondary"
              size="small"
              leadingIcon={RiCloseCircleLine}
              loading={busy}
              onClick={onRemove}
            >
              Unschedule
            </Button>
          )}
          {detail.status === "failed" && (
            <>
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiRefreshLine}
                loading={busy}
                onClick={onRetry}
              >
                Retry
              </Button>
              <Button
                variant="secondary"
                size="small"
                leadingIcon={RiDeleteBinLine}
                loading={busy}
                onClick={onRemove}
              >
                Delete
              </Button>
            </>
          )}
        </div>
      </div>

      {detail.error && (
        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-border-error-default bg-status-rose-background px-4 py-3">
          <RiErrorWarningLine
            className="mt-0.5 size-4 shrink-0 text-status-rose-text"
            aria-hidden
          />
          <div className="min-w-0">
            <p className="text-body-2-medium text-status-rose-text">
              Last send attempt failed
            </p>
            <p className="mt-0.5 break-words text-body-2-regular text-status-rose-text">
              {detail.error}
            </p>
          </div>
        </div>
      )}

      <dl className="mt-4 grid gap-x-6 gap-y-2 rounded-xl border border-border-button-default bg-background-primary-default px-4 py-3 text-body-2-regular sm:grid-cols-[7rem_minmax(0,1fr)]">
        <dt className="text-text-tertiary">From</dt>
        <dd className="min-w-0 break-words text-text-primary">
          {senderEmail ?? "You"}
        </dd>
        <dt className="text-text-tertiary">To</dt>
        <dd className="min-w-0 break-words text-text-primary">
          {detail.to.join(", ") || "—"}
        </dd>
        {detail.cc.length > 0 && (
          <>
            <dt className="text-text-tertiary">Cc</dt>
            <dd className="min-w-0 break-words text-text-primary">
              {detail.cc.join(", ")}
            </dd>
          </>
        )}
        {detail.bcc.length > 0 && (
          <>
            <dt className="text-text-tertiary">Bcc</dt>
            <dd className="min-w-0 break-words text-text-primary">
              {detail.bcc.join(", ")}
            </dd>
          </>
        )}
        {detail.replyTo && detail.replyTo.length > 0 && (
          <>
            <dt className="text-text-tertiary">Reply-To</dt>
            <dd className="min-w-0 break-words text-text-primary">
              {detail.replyTo.join(", ")}
            </dd>
          </>
        )}
        <dt className="text-text-tertiary">Timing</dt>
        <dd className="min-w-0 text-text-primary">
          {formatWhen(detail.scheduledAt)}
          {detail.sentAt ? ` · sent ${formatWhen(detail.sentAt)}` : ""}
        </dd>
      </dl>

      {detail.attachments && detail.attachments.length > 0 && (
        <div className="mt-4 rounded-xl border border-border-button-default bg-background-primary-default px-4 py-3">
          <p className="text-body-2-medium text-text-tertiary">Attachments</p>
          <ul className="mt-2 flex flex-col gap-1.5">
            {detail.attachments.map((a) => (
              <li
                key={a.id}
                className="flex min-h-10 items-center gap-2.5 rounded-lg border border-border-button-default bg-background-primary-default px-3 py-2 text-body-2-medium text-text-primary"
              >
                <RiAttachmentLine
                  className="size-4 shrink-0 text-foreground-icon-tertiary"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">{a.filename}</span>
                <span className="shrink-0 text-caption-1-medium tabular-nums text-text-tertiary">
                  {formatBytes(a.size)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <article className="mt-4 overflow-hidden rounded-xl border border-border-button-default bg-background-primary-default">
        <header className="border-b border-separator-border px-4 py-3">
          <h2 className="font-display text-body-medium font-semibold text-text-primary">
            Message preview
          </h2>
          <p className="mt-0.5 truncate text-body-2-regular text-text-tertiary">
            To {detail.to.join(", ") || "—"}
          </p>
        </header>
        <div className="px-4 py-4">
          <EmailViewer html={detail.html} text={detail.text} />
        </div>
      </article>
    </div>
  );
}
