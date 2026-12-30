import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RiDeleteBinLine, RiEditLine } from "@remixicon/react";
import { api, ApiError, type Draft, type Mailbox } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { queryKeys } from "../lib/query";
import { AppShell } from "../components/AppShell";
import { Composer } from "../components/Composer";
import { Avatar, Empty, Skeleton } from "../components/ui";
import {
  BulkActionBar,
  BulkActionButton,
  SelectionCheckbox,
} from "../components/Selection";
import { resolveActiveMailbox } from "../lib/mailbox";
import { PullToRefresh } from "../components/PullToRefresh";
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

function previewOf(draft: Draft): string {
  const text = (draft.text || draft.html.replace(/<[^>]+>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
  return text.slice(0, 180);
}

function recipientsLabel(draft: Draft): string {
  if (draft.to.length === 0) return "(no recipient)";
  const first = draft.to[0];
  return draft.to.length > 1 ? `${first} +${draft.to.length - 1}` : first;
}

export function DraftsPage() {
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [editingDraft, setEditingDraft] = useState<Draft | null>(null);
  const [composing, setComposing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const draftsQuery = useQuery({
    queryKey: queryKeys.drafts,
    queryFn: async () => (await api.drafts()).drafts,
    staleTime: 30_000,
  });
  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });

  const allDrafts = draftsQuery.data ?? [];
  const mailboxes: Mailbox[] = mailboxesQuery.data ?? [];
  const activeMailbox = resolveActiveMailbox(
    mailboxes,
    searchParams.get("mailbox"),
  );
  const drafts = activeMailbox
    ? allDrafts.filter((draft) => draft.mailboxId === activeMailbox.id)
    : allDrafts;
  const loading = draftsQuery.isPending || mailboxesQuery.isPending;
  const editingMailbox = editingDraft
    ? (mailboxes.find((m) => m.id === editingDraft.mailboxId) ?? null)
    : null;
  const selectedDrafts = drafts.filter((d) => selectedIds.has(d.id));
  const selectedCount = selectedDrafts.length;
  const allSelected = drafts.length > 0 && selectedCount === drafts.length;
  const someSelected = selectedCount > 0 && !allSelected;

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
    else setSelectedIds(new Set(drafts.map((d) => d.id)));
  }

  async function removeDraft(draft: Draft) {
    setDeletingId(draft.id);
    try {
      await queryClient.cancelQueries({ queryKey: queryKeys.drafts });
      await api.deleteDraft(draft.id);
      queryClient.setQueryData<Draft[]>(queryKeys.drafts, (prev = []) =>
        prev.filter((d) => d.id !== draft.id),
      );
      setSelectedIds((prev) => {
        if (!prev.has(draft.id)) return prev;
        const next = new Set(prev);
        next.delete(draft.id);
        return next;
      });
      await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
      toast.success("Draft deleted.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete draft",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function removeSelectedDrafts() {
    if (selectedDrafts.length === 0) return;
    const ids = selectedDrafts.map((d) => d.id);
    const idSet = new Set(ids);
    const previous = queryClient.getQueryData<Draft[]>(queryKeys.drafts);
    setBulkDeleting(true);
    try {
      await queryClient.cancelQueries({ queryKey: queryKeys.drafts });
      queryClient.setQueryData<Draft[]>(queryKeys.drafts, (prev = []) =>
        prev.filter((d) => !idSet.has(d.id)),
      );
      const deleted = await api.bulkDeleteDrafts(ids);
      if (editingDraft && idSet.has(editingDraft.id)) setEditingDraft(null);
      clearSelection();
      await queryClient.invalidateQueries({ queryKey: queryKeys.drafts });
      toast.success(`Deleted ${deleted} draft${deleted === 1 ? "" : "s"}.`);
    } catch (err) {
      queryClient.setQueryData(queryKeys.drafts, previous);
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete drafts",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <AppShell title="Drafts" fill onCompose={() => setComposing(true)}>
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden bg-background-primary-default">
        {!loading && drafts.length > 0 && (
          <div className="flex shrink-0 items-center gap-2 border-b border-separator-border px-3 py-2 sm:px-5">
            <SelectionCheckbox
              checked={allSelected}
              indeterminate={someSelected}
              onChange={toggleSelectAll}
              label={allSelected ? "Deselect all drafts" : "Select all drafts"}
              disabled={bulkDeleting}
            />
            <span className="text-body-2-medium text-text-secondary">
              {selectedCount > 0
                ? `${selectedCount} of ${drafts.length} selected`
                : "Select all"}
            </span>
          </div>
        )}
        {selectedCount > 0 && (
          <BulkActionBar>
            <BulkActionButton
              label="Delete"
              icon={RiDeleteBinLine}
              destructive
              onClick={() => void removeSelectedDrafts()}
              disabled={bulkDeleting}
              loading={bulkDeleting}
            />
          </BulkActionBar>
        )}
        <PullToRefresh
          disabled={!activeMailbox}
          onRefresh={async () => {
            await queryClient.invalidateQueries({
              queryKey: queryKeys.drafts,
            });
            await queryClient.invalidateQueries({
              queryKey: queryKeys.mailboxes,
            });
          }}
        >
          {loading ? (
            <div className="flex flex-1 flex-col gap-2 p-3">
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
          ) : drafts.length === 0 ? (
            <div className="flex min-h-0 h-full items-center justify-center">
              <Empty illustration="drafts" title="Nothing in drafts" />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <ul className="divide-y divide-separator-border">
                {drafts.map((draft) => (
                  <li
                    key={draft.id}
                    className={cx(
                      "flex items-start gap-2 px-3 py-2 transition-colors sm:px-5",
                      selectedIds.has(draft.id) &&
                        "bg-background-secondary-default",
                    )}
                  >
                    <div className="pt-2">
                      <SelectionCheckbox
                        checked={selectedIds.has(draft.id)}
                        onChange={() => toggleSelected(draft.id)}
                        label={
                          selectedIds.has(draft.id)
                            ? `Deselect draft: ${draft.subject || "(no subject)"}`
                            : `Select draft: ${draft.subject || "(no subject)"}`
                        }
                        disabled={bulkDeleting || deletingId === draft.id}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingDraft(draft)}
                      className="flex min-w-0 flex-1 items-start gap-3 rounded-lg px-1 py-1 text-start transition-colors sm:px-2"
                    >
                      <Avatar
                        name={draft.to[0] ?? draft.subject ?? "Draft"}
                        seed={draft.to[0] ?? draft.id}
                        size={32}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-baseline gap-2">
                          <span className="min-w-0 flex-1 truncate text-body-medium text-text-primary">
                            {recipientsLabel(draft)}
                          </span>
                          <span className="shrink-0 text-body-2-regular text-text-tertiary">
                            {formatDate(draft.updatedAt)}
                          </span>
                        </span>
                        <span className="block truncate text-body-medium text-text-primary">
                          {draft.subject.trim() || "(no subject)"}
                        </span>
                        {previewOf(draft) && (
                          <span className="block truncate text-body-2-regular text-text-tertiary">
                            {previewOf(draft)}
                          </span>
                        )}
                      </span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setEditingDraft(draft)}
                        aria-label={`Edit draft ${draft.subject || "(no subject)"}`}
                        title="Edit draft"
                        className="flex size-9 items-center justify-center rounded-md text-foreground-icon-tertiary transition-colors hover:bg-background-secondary-hover hover:text-foreground-icon-primary sm:size-8"
                      >
                        <RiEditLine className="size-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeDraft(draft)}
                        disabled={deletingId === draft.id}
                        aria-label={`Delete draft ${draft.subject || "(no subject)"}`}
                        title="Delete draft"
                        className="flex size-9 items-center justify-center rounded-md text-foreground-icon-tertiary transition-colors hover:bg-background-secondary-hover hover:text-status-rose-text disabled:opacity-50 sm:size-8"
                      >
                        <RiDeleteBinLine className="size-4" aria-hidden />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </PullToRefresh>
      </section>

      {editingDraft && editingMailbox && (
        <Composer
          mailbox={editingMailbox}
          draft={editingDraft}
          replyToThreadId={editingDraft.threadId ?? undefined}
          onClose={() => setEditingDraft(null)}
          onSent={() => setEditingDraft(null)}
        />
      )}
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
