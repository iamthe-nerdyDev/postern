import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import {
  RiSearchLine,
  RiAddLine,
  RiEditLine,
  RiDeleteBinLine,
  RiStarFill,
  RiStarLine,
  RiCloseLine,
  RiDownload2Line,
  RiArrowUpLine,
  RiArrowDownLine,
  RiArrowUpDownLine,
} from "@remixicon/react";
import { api, ApiError, type Contact, type Mailbox } from "../lib/api";
import { useToast } from "../context/ToastContext";
import { queryKeys } from "../lib/query";
import { AppShell } from "../components/AppShell";
import { Composer } from "../components/Composer";
import { PullToRefresh } from "../components/PullToRefresh";
import {
  BulkActionBar,
  BulkActionButton,
  SelectionCheckbox,
} from "../components/Selection";
import {
  Avatar,
  Button,
  Empty,
  Field,
  Input,
  Skeleton,
  Switch,
  Textarea,
} from "../components/ui";
import { resolveActiveMailbox } from "../lib/mailbox";
import { cx } from "@/utils/cx";

interface ContactForm {
  name: string;
  email: string;
  company: string;
  phone: string;
  notes: string;
  favorite: boolean;
}

const emptyForm: ContactForm = {
  name: "",
  email: "",
  company: "",
  phone: "",
  notes: "",
  favorite: false,
};

function formFromContact(c: Contact): ContactForm {
  return {
    name: c.name,
    email: c.email,
    company: c.company ?? "",
    phone: c.phone ?? "",
    notes: c.notes ?? "",
    favorite: c.favorite,
  };
}

function OptionalText({
  value,
  className,
}: {
  value?: string;
  className?: string;
}) {
  const trimmed = value?.trim();
  if (!trimmed) {
    return <span className="text-text-placeholder">None</span>;
  }
  return (
    <span className={className} title={trimmed}>
      {trimmed}
    </span>
  );
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function downloadContactsCsv(rows: Contact[]) {
  const data = [
    ["Name", "Email", "Company", "Phone", "Notes", "Favorite"],
    ...rows.map((c) => [
      c.name,
      c.email,
      c.company ?? "",
      c.phone ?? "",
      c.notes ?? "",
      c.favorite ? "yes" : "no",
    ]),
  ];
  const csv = data.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "postern-contacts.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ContactsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [editing, setEditing] = useState<Contact | "new" | null>(null);
  const [form, setForm] = useState<ContactForm>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [sorting, setSorting] = useState<SortingState>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState<
    "favorite" | "unfavorite" | "delete" | null
  >(null);

  useEffect(() => {
    const t = window.setTimeout(
      () => setDebouncedQuery(query.trim()),
      query ? 200 : 0,
    );
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    setSelectedIds(new Set());
  }, [debouncedQuery]);

  useEffect(() => {
    if (!editing) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setEditing(null);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [editing]);

  const contactsQuery = useQuery({
    queryKey: queryKeys.contacts(debouncedQuery),
    queryFn: async () =>
      (await api.contacts(debouncedQuery || undefined)).contacts,
    staleTime: 60_000,
    placeholderData: (previous) => previous,
  });
  const contacts = contactsQuery.data ?? [];
  const loading = contactsQuery.isPending;

  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const mailboxes: Mailbox[] = mailboxesQuery.data ?? [];
  const activeMailbox = resolveActiveMailbox(
    mailboxes,
    new URLSearchParams(window.location.search).get("mailbox"),
  );

  const [composing, setComposing] = useState(false);

  const selectedContacts = useMemo(
    () => contacts.filter((c) => selectedIds.has(c.id)),
    [contacts, selectedIds],
  );
  const selectedCount = selectedContacts.length;
  const allSelected = contacts.length > 0 && selectedCount === contacts.length;
  const someSelected = selectedCount > 0 && !allSelected;
  const allSelectedFavorite =
    selectedCount > 0 && selectedContacts.every((c) => c.favorite);
  const canBulk = !loading && contacts.length > 0;

  async function refreshContacts() {
    await queryClient.invalidateQueries({ queryKey: ["contacts"] });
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
    if (allSelected) clearSelection();
    else setSelectedIds(new Set(contacts.map((c) => c.id)));
  }

  function openNew() {
    setEditing("new");
    setForm(emptyForm);
  }

  function openEdit(contact: Contact) {
    setEditing(contact);
    setForm(formFromContact(contact));
  }

  async function save() {
    if (!form.name.trim()) {
      toast.error("Name is required.");
      return;
    }
    if (
      !form.email.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())
    ) {
      toast.error("Enter a valid email address.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        company: form.company.trim() || undefined,
        phone: form.phone.trim() || undefined,
        notes: form.notes.trim() || undefined,
        favorite: form.favorite,
      };
      if (editing === "new") {
        await api.createContact(payload);
        toast.success(`${payload.name} was added to Contacts.`);
      } else if (editing) {
        await api.updateContact(editing.id, {
          ...payload,
          company: form.company.trim(),
          phone: form.phone.trim(),
          notes: form.notes.trim(),
        });
        toast.success(`${payload.name} was updated.`);
      }
      setEditing(null);
      await refreshContacts();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not save contact",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleFavorite(contact: Contact) {
    const next = !contact.favorite;
    queryClient.setQueriesData<Contact[]>({ queryKey: ["contacts"] }, (prev) =>
      prev?.map((c) => (c.id === contact.id ? { ...c, favorite: next } : c)),
    );
    try {
      await api.updateContact(contact.id, { favorite: next });
      await refreshContacts();
    } catch (err) {
      queryClient.setQueriesData<Contact[]>(
        { queryKey: ["contacts"] },
        (prev) =>
          prev?.map((c) =>
            c.id === contact.id ? { ...c, favorite: contact.favorite } : c,
          ),
      );
      toast.error(
        err instanceof ApiError ? err.message : "Could not update favorite",
      );
    }
  }

  async function remove(contact: Contact) {
    setDeletingId(contact.id);
    try {
      await api.deleteContact(contact.id);
      setSelectedIds((prev) => {
        if (!prev.has(contact.id)) return prev;
        const next = new Set(prev);
        next.delete(contact.id);
        return next;
      });
      await refreshContacts();
      toast.success(`${contact.name} was removed.`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete contact",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function bulkSetFavorite(favorite: boolean) {
    if (selectedContacts.length === 0) return;
    const ids = selectedContacts.map((c) => c.id);
    const idSet = new Set(ids);
    const previous = queryClient.getQueriesData<Contact[]>({
      queryKey: ["contacts"],
    });

    setBulkBusy(favorite ? "favorite" : "unfavorite");
    queryClient.setQueriesData<Contact[]>({ queryKey: ["contacts"] }, (prev) =>
      prev?.map((c) => (idSet.has(c.id) ? { ...c, favorite } : c)),
    );
    try {
      const updated = await api.bulkFavoriteContacts(ids, favorite);
      clearSelection();
      await refreshContacts();
      toast.success(
        favorite
          ? `Added ${updated} contact${updated === 1 ? "" : "s"} to favorites.`
          : `Removed ${updated} contact${updated === 1 ? "" : "s"} from favorites.`,
      );
    } catch (err) {
      for (const [key, data] of previous) {
        queryClient.setQueryData(key, data);
      }
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not update selected contacts",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  async function bulkDelete() {
    if (selectedContacts.length === 0) return;
    const ids = selectedContacts.map((c) => c.id);
    const idSet = new Set(ids);
    const confirmed = window.confirm(
      `Delete ${ids.length} contact${ids.length === 1 ? "" : "s"}? This cannot be undone.`,
    );
    if (!confirmed) return;

    const previous = queryClient.getQueriesData<Contact[]>({
      queryKey: ["contacts"],
    });
    setBulkBusy("delete");
    queryClient.setQueriesData<Contact[]>({ queryKey: ["contacts"] }, (prev) =>
      prev?.filter((c) => !idSet.has(c.id)),
    );
    try {
      const deleted = await api.bulkDeleteContacts(ids);
      clearSelection();
      await refreshContacts();
      toast.success(`Deleted ${deleted} contact${deleted === 1 ? "" : "s"}.`);
    } catch (err) {
      for (const [key, data] of previous) {
        queryClient.setQueryData(key, data);
      }
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete contacts",
      );
    } finally {
      setBulkBusy(null);
    }
  }

  function exportCsv(rows: Contact[]) {
    if (rows.length === 0) return;
    downloadContactsCsv(rows);
    toast.success(
      `Exported ${rows.length} contact${rows.length === 1 ? "" : "s"} to CSV.`,
    );
  }

  function SortHeader({
    label,
    columnId,
  }: {
    label: string;
    columnId: string;
  }) {
    const column = table.getColumn(columnId);
    const sorted = column?.getIsSorted();
    return (
      <button
        type="button"
        onClick={() => column?.toggleSorting(undefined, sorted !== "desc")}
        aria-label={`Sort by ${label}`}
        title={`Sort by ${label}`}
        className={cx(
          "group/sort inline-flex items-center gap-1.5 rounded-md uppercase tracking-[0.06em] outline-none transition-colors hover:text-text-primary focus-visible:ring-2 focus-visible:ring-border-focus-ring",
          sorted && "text-text-primary",
        )}
      >
        {label}
        {sorted === "asc" ? (
          <RiArrowUpLine className="size-3.5 shrink-0" aria-hidden />
        ) : sorted === "desc" ? (
          <RiArrowDownLine className="size-3.5 shrink-0" aria-hidden />
        ) : (
          <RiArrowUpDownLine
            className="size-3.5 shrink-0 opacity-40 transition-opacity group-hover/sort:opacity-80"
            aria-hidden
          />
        )}
      </button>
    );
  }

  const columns: ColumnDef<Contact>[] = [
    {
      id: "select",
      size: 44,
      header: () => (
        <SelectionCheckbox
          checked={allSelected}
          indeterminate={someSelected}
          onChange={toggleSelectAll}
          label={allSelected ? "Deselect all contacts" : "Select all contacts"}
          disabled={!canBulk || bulkBusy !== null}
        />
      ),
      cell: ({ row }) => {
        const c = row.original;
        const checked = selectedIds.has(c.id);
        return (
          <SelectionCheckbox
            checked={checked}
            onChange={() => toggleSelected(c.id)}
            label={
              checked
                ? `Deselect contact: ${c.name}`
                : `Select contact: ${c.name}`
            }
            disabled={bulkBusy !== null || deletingId === c.id}
          />
        );
      },
    },
    {
      id: "favorite",
      header: () => <span className="sr-only">Favorite</span>,
      size: 48,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <button
            type="button"
            onClick={() => void toggleFavorite(c)}
            aria-label={
              c.favorite ? `Unfavorite ${c.name}` : `Favorite ${c.name}`
            }
            aria-pressed={c.favorite}
            className={cx(
              "flex size-8 items-center justify-center rounded-lg transition-colors hover:bg-background-secondary-hover",
              c.favorite
                ? "text-status-yellow-text"
                : "text-foreground-icon-tertiary hover:text-foreground-icon-primary",
            )}
          >
            {c.favorite ? (
              <RiStarFill className="size-4" aria-hidden />
            ) : (
              <RiStarLine className="size-4" aria-hidden />
            )}
          </button>
        );
      },
    },
    {
      accessorKey: "name",
      header: () => <SortHeader label="Name" columnId="name" />,
      size: 200,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={c.name} seed={c.email} size={30} />
            <span className="truncate text-text-primary" title={c.name}>
              {c.name}
            </span>
          </div>
        );
      },
    },
    {
      accessorKey: "email",
      header: () => <SortHeader label="Email" columnId="email" />,
      size: 220,
      cell: ({ row }) => (
        <span
          className="block truncate text-text-secondary"
          title={row.original.email}
        >
          {row.original.email}
        </span>
      ),
    },
    {
      accessorKey: "company",
      header: () => <SortHeader label="Company" columnId="company" />,
      size: 150,
      cell: ({ row }) => (
        <OptionalText
          value={row.original.company}
          className="block truncate text-text-secondary"
        />
      ),
    },
    {
      accessorKey: "phone",
      header: () => <SortHeader label="Phone" columnId="phone" />,
      size: 140,
      cell: ({ row }) => (
        <OptionalText
          value={row.original.phone}
          className="block truncate text-text-secondary"
        />
      ),
    },
    {
      id: "notes",
      header: () => <SortHeader label="Notes" columnId="notes" />,
      accessorFn: (row) => row.notes ?? "",
      cell: ({ row }) => (
        <OptionalText
          value={row.original.notes}
          className="line-clamp-2 text-text-tertiary"
        />
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      size: 116,
      cell: ({ row }) => {
        const c = row.original;
        return (
          <div className="flex items-center justify-end gap-0.5">
            <button
              type="button"
              onClick={() => openEdit(c)}
              aria-label={`Edit ${c.name}`}
              title="Edit contact"
              className="rounded-lg p-1.5 text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
            >
              <RiEditLine className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => void remove(c)}
              disabled={deletingId === c.id}
              aria-label={`Delete ${c.name}`}
              title="Delete contact"
              className="rounded-lg p-1.5 text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive disabled:opacity-50"
            >
              <RiDeleteBinLine className="size-4" aria-hidden />
            </button>
          </div>
        );
      },
    },
  ];

  const table = useReactTable({
    data: contacts,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    sortDescFirst: false,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getRowId: (row) => row.id,
  });

  return (
    <AppShell
      title="Contacts"
      actions={
        <Button leadingIcon={RiAddLine} onClick={openNew}>
          Add contact
        </Button>
      }
      fill
      onCompose={() => setComposing(true)}
    >
      <section className="flex min-h-0 flex-1 flex-col bg-background-primary-default">
        <div className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
          <div className="relative min-w-[200px] flex-1 sm:max-w-xs">
            <RiSearchLine
              className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-foreground-icon-tertiary"
              aria-hidden
            />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label="Search contacts"
              className="ps-8"
            />
          </div>
          {!loading && contacts.length > 0 && (
            <span className="hidden text-body-2-regular text-text-tertiary sm:inline">
              {contacts.length} contact{contacts.length === 1 ? "" : "s"}
            </span>
          )}
          <Button
            variant="secondary"
            leadingIcon={RiDownload2Line}
            onClick={() => exportCsv(contacts)}
            disabled={loading || contacts.length === 0}
            className="ms-auto"
          >
            Export CSV
          </Button>
        </div>

        {selectedCount > 0 && (
          <BulkActionBar>
            <span className="me-1 whitespace-nowrap text-body-2-medium text-text-primary">
              {selectedCount} selected
            </span>
            <BulkActionButton
              label={
                allSelectedFavorite ? "Remove favorite" : "Add to favorites"
              }
              icon={allSelectedFavorite ? RiStarLine : RiStarFill}
              onClick={() => void bulkSetFavorite(!allSelectedFavorite)}
              disabled={bulkBusy !== null}
              loading={bulkBusy === "favorite" || bulkBusy === "unfavorite"}
            />
            <BulkActionButton
              label="Export"
              icon={RiDownload2Line}
              onClick={() => exportCsv(selectedContacts)}
              disabled={bulkBusy !== null}
            />
            <BulkActionButton
              label="Delete"
              icon={RiDeleteBinLine}
              destructive
              onClick={() => void bulkDelete()}
              disabled={bulkBusy !== null}
              loading={bulkBusy === "delete"}
            />
            <button
              type="button"
              onClick={clearSelection}
              aria-label="Clear selection"
              title="Clear selection"
              className="ms-auto flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-icon-tertiary transition-colors hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
            >
              <RiCloseLine className="size-4" aria-hidden />
            </button>
          </BulkActionBar>
        )}
        <PullToRefresh
          disabled={!activeMailbox}
          onRefresh={async () => {
            await refreshContacts();
            await queryClient.invalidateQueries({
              queryKey: queryKeys.mailboxes,
            });
          }}
        >
          {loading ? (
            <div className="flex flex-col gap-4 px-4 py-4 sm:px-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-4">
                  <Skeleton className="size-7 rounded-full" />
                  <Skeleton className="h-3 w-40" />
                  <Skeleton className="h-3 w-52" />
                  <Skeleton className="hidden h-3 w-32 sm:block" />
                  <Skeleton className="ms-auto h-7 w-16 rounded-lg" />
                </div>
              ))}
            </div>
          ) : contacts.length === 0 ? (
            <div className="flex min-h-0 h-full items-center justify-center overflow-y-auto">
              <Empty
                illustration="contacts"
                title={query ? "No matching contacts" : "No contacts yet"}
              />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-auto">
              <table className="w-full min-w-[1040px] table-fixed border-separate border-spacing-0 text-body-2-medium">
                <colgroup>
                  {table.getFlatHeaders().map((header) => (
                    <col
                      key={header.id}
                      style={
                        header.column.id === "notes"
                          ? undefined
                          : { width: header.getSize() }
                      }
                    />
                  ))}
                </colgroup>
                <thead>
                  {table.getHeaderGroups().map((headerGroup) => (
                    <tr key={headerGroup.id}>
                      {headerGroup.headers.map((header) => (
                        <th
                          key={header.id}
                          scope="col"
                          aria-sort={
                            header.column.getIsSorted() === "asc"
                              ? "ascending"
                              : header.column.getIsSorted() === "desc"
                                ? "descending"
                                : undefined
                          }
                          className={cx(
                            "sticky top-0 z-10 border-b border-separator-border bg-background-secondary-default/95 px-4 py-2.5 text-start text-caption-1-medium font-medium uppercase tracking-[0.06em] text-text-tertiary backdrop-blur",
                            header.column.id === "select" && "w-11 ps-4 pe-0",
                            header.column.id === "favorite" && "pe-0",
                            header.column.id === "actions" && "text-end",
                          )}
                        >
                          {header.isPlaceholder
                            ? null
                            : flexRender(
                                header.column.columnDef.header,
                                header.getContext(),
                              )}
                        </th>
                      ))}
                    </tr>
                  ))}
                </thead>
                <tbody>
                  {table.getRowModel().rows.map((row) => {
                    const checked = selectedIds.has(row.original.id);
                    return (
                      <tr
                        key={row.id}
                        className={cx(
                          "group transition-colors hover:bg-background-secondary-hover/60",
                          checked && "bg-background-secondary-default",
                        )}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td
                            key={cell.id}
                            className={cx(
                              "border-b border-separator-border px-4 py-3 align-middle group-last:border-b-0",
                              cell.column.id === "select" && "w-11 ps-4 pe-0",
                              cell.column.id === "favorite" && "pe-0",
                            )}
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext(),
                            )}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </PullToRefresh>
      </section>

      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditing(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={editing === "new" ? "Add contact" : "Edit contact"}
            className="flex max-h-[90dvh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-separator-border px-5 py-3">
              <h2 className="text-title-3-semibold text-text-primary">
                {editing === "new" ? "Add contact" : "Edit contact"}
              </h2>
              <button
                onClick={() => setEditing(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-foreground-icon-secondary hover:bg-background-secondary-hover"
              >
                <RiCloseLine className="size-5" aria-hidden />
              </button>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              <Field label="Name">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  autoFocus
                />
              </Field>
              <Field label="Email">
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Company">
                  <Input
                    value={form.company}
                    onChange={(e) =>
                      setForm({ ...form, company: e.target.value })
                    }
                  />
                </Field>
                <Field label="Phone">
                  <Input
                    value={form.phone}
                    onChange={(e) =>
                      setForm({ ...form, phone: e.target.value })
                    }
                  />
                </Field>
              </div>
              <Field label="Notes">
                <Textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  className="min-h-[80px]"
                />
              </Field>
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border-button-default px-3 py-2.5">
                <div>
                  <p className="text-body-medium text-text-primary">Favorite</p>
                </div>
                <Switch
                  checked={form.favorite}
                  onChange={(v) => setForm({ ...form, favorite: v })}
                  label="Favorite contact"
                />
              </div>
            </div>

            <footer className="flex justify-end gap-2 border-t border-separator-border px-5 py-3">
              <Button variant="secondary" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button onClick={save} loading={saving}>
                {editing === "new" ? "Add contact" : "Save changes"}
              </Button>
            </footer>
          </div>
        </div>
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
