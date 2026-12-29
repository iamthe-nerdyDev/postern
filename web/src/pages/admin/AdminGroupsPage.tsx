import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiTeamLine,
  RiAddLine,
  RiEditLine,
  RiCloseLine,
  RiDeleteBinLine,
} from "@remixicon/react";
import { api, ApiError, type AdminGroup } from "../../lib/api";
import { queryKeys } from "../../lib/query";
import { useToast } from "../../context/ToastContext";
import {
  Button,
  Card,
  Field,
  Input,
  MultiSelect,
  Select,
} from "../../components/ui";

export function AdminGroupsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const groupsQuery = useQuery({
    queryKey: queryKeys.adminGroups,
    queryFn: async () => (await api.adminGroups()).groups,
    staleTime: 60_000,
  });
  const usersQuery = useQuery({
    queryKey: queryKeys.adminUsers,
    queryFn: async () => (await api.adminUsers()).users,
    staleTime: 60_000,
  });
  const settingsQuery = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api.settings(),
    staleTime: 5 * 60_000,
  });
  const groups = groupsQuery.data ?? [];
  const users = usersQuery.data ?? [];
  const domain = settingsQuery.data?.sendingDomain ?? "";
  const [address, setAddress] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [members, setMembers] = useState<string[]>([]);
  const [adminUserId, setAdminUserId] = useState("");
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AdminGroup | null>(null);
  const [editName, setEditName] = useState("");
  const [editMembers, setEditMembers] = useState<string[]>([]);
  const [editAdmin, setEditAdmin] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<AdminGroup | null>(null);
  const [deleting, setDeleting] = useState(false);

  const userOptions = users.map((u) => ({
    value: u.id,
    label: `${u.firstName} ${u.lastName ?? ""}`.trim(),
    hint: u.email,
  }));

  function userName(id?: string | null): string {
    if (!id) return "—";
    const user = users.find((u) => u.id === id);
    return user
      ? `${user.firstName} ${user.lastName ?? ""}`.trim()
      : "Unknown user";
  }

  async function refreshGroups() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: queryKeys.adminGroups }),
      queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes }),
    ]);
  }

  function chooseAdmin(id: string) {
    setAdminUserId(id);
    if (id) setMembers((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }

  function changeMembers(next: string[]) {
    setMembers(next);
    if (adminUserId && !next.includes(adminUserId)) setAdminUserId("");
  }

  async function createGroup() {
    if (!address.trim()) {
      toast.error("Enter a group address.");
      return;
    }
    setCreating(true);
    try {
      await api.createGroup({
        address: address.trim(),
        displayName: displayName.trim() || undefined,
        memberUserIds: members,
        ownerUserId: adminUserId || null,
      });
      setAddress("");
      setDisplayName("");
      setMembers([]);
      setAdminUserId("");
      await refreshGroups();
      toast.success("Group created.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not create group",
      );
    } finally {
      setCreating(false);
    }
  }

  function openEdit(group: AdminGroup) {
    setEditing(group);
    setEditName(group.displayName ?? "");
    setEditMembers(group.memberUserIds);
    setEditAdmin(group.ownerUserId ?? "");
  }

  function chooseEditAdmin(id: string) {
    setEditAdmin(id);
    if (id)
      setEditMembers((prev) => (prev.includes(id) ? prev : [...prev, id]));
  }

  function changeEditMembers(next: string[]) {
    setEditMembers(next);
    if (editAdmin && !next.includes(editAdmin)) setEditAdmin("");
  }

  async function deleteGroup() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteGroup(deleteTarget.id);
      await refreshGroups();
      toast.success("Group deleted.");
      setDeleteTarget(null);
      setEditing(null);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete group",
      );
    } finally {
      setDeleting(false);
    }
  }

  async function saveGroup() {
    if (!editing) return;
    setSaving(true);
    try {
      const nextMembers =
        editAdmin && !editMembers.includes(editAdmin)
          ? [...editMembers, editAdmin]
          : editMembers;
      await api.updateGroup(editing.id, {
        displayName: editName.trim() || null,
        memberUserIds: nextMembers,
        ownerUserId: editAdmin || null,
      });
      await refreshGroups();
      toast.success("Group updated.");
      setEditing(null);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not update group",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-display-4-medium text-text-primary">Groups</h1>
        <p className="mt-1 text-body-regular text-text-secondary">
          Manage shared mailboxes, members and group admins.
        </p>
      </div>

      <Card title="Create group" icon={RiTeamLine}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Group address">
            <div className="flex items-center gap-1.5">
              <Input
                placeholder="support"
                value={address}
                onChange={(e) =>
                  setAddress(
                    e.target.value.replace(/[^a-z0-9._-]/gi, "").toLowerCase(),
                  )
                }
              />
              <span className="shrink-0 text-body-medium text-text-tertiary">
                @{domain}
              </span>
            </div>
          </Field>
          <Field label="Display name">
            <Input
              placeholder="Support"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <Field label="Members">
            <MultiSelect
              ariaLabel="Group members"
              options={userOptions}
              value={members}
              onChange={changeMembers}
              placeholder="Select members…"
              emptyText="No users available"
            />
          </Field>
          <Field label="Group admin">
            <Select
              aria-label="Group admin"
              value={adminUserId}
              onChange={(e) => chooseAdmin(e.target.value)}
            >
              <option value="">No admin</option>
              {userOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} · {option.hint}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="mt-4 flex justify-end">
          <Button
            leadingIcon={RiAddLine}
            loading={creating}
            onClick={createGroup}
          >
            Create group
          </Button>
        </div>
      </Card>

      {groups.length === 0 ? null : (
        <Card title="All groups" icon={RiTeamLine} flush>
          <div className="overflow-x-auto">
            <table className="w-full text-body-medium">
              <thead>
                <tr className="border-b border-separator-border text-body-2-medium text-text-tertiary">
                  <th className="px-5 py-2.5 text-start font-normal">
                    Address
                  </th>
                  <th className="px-5 py-2.5 text-start font-normal">Name</th>
                  <th className="px-5 py-2.5 text-start font-normal">Admin</th>
                  <th className="px-5 py-2.5 text-end font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr
                    key={g.id}
                    className="border-b border-separator-border last:border-0 hover:bg-background-secondary-hover"
                  >
                    <td className="px-5 py-3 text-text-primary">{g.address}</td>
                    <td className="px-5 py-3 text-text-secondary">
                      {g.displayName || "—"}
                    </td>
                    <td className="px-5 py-3 text-text-secondary">
                      {userName(g.ownerUserId)}
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end">
                        <Button
                          variant="secondary"
                          size="xs"
                          className="h-8.5 rounded-lg"
                          leadingIcon={RiEditLine}
                          onClick={() => openEdit(g)}
                        >
                          Manage
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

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
            aria-label={`Manage ${editing.address}`}
            className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl"
          >
            <header className="flex items-center justify-between gap-3 border-b border-separator-border px-5 py-3">
              <div className="min-w-0">
                <h2 className="truncate text-title-3-semibold text-text-primary">
                  Manage group
                </h2>
                <p className="truncate text-body-2-regular text-text-tertiary">
                  {editing.address}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-foreground-icon-secondary hover:bg-background-secondary-hover"
              >
                <RiCloseLine className="size-5" aria-hidden />
              </button>
            </header>
            <div className="flex-1 space-y-3 overflow-y-auto p-5">
              <Field label="Display name">
                <Input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Support"
                />
              </Field>
              <Field label="Members">
                <MultiSelect
                  ariaLabel="Edit group members"
                  options={userOptions}
                  value={editMembers}
                  onChange={changeEditMembers}
                  placeholder="Select members…"
                  emptyText="No users available"
                />
              </Field>
              <Field label="Group admin">
                <Select
                  aria-label="Edit group admin"
                  value={editAdmin}
                  onChange={(e) => chooseEditAdmin(e.target.value)}
                >
                  <option value="">No admin</option>
                  {userOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label} · {option.hint}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-separator-border px-5 py-3">
              <Button
                variant="danger"
                size="small"
                leadingIcon={RiDeleteBinLine}
                onClick={() => setDeleteTarget(editing)}
              >
                Delete group
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button onClick={saveGroup} loading={saving}>
                  Save changes
                </Button>
              </div>
            </footer>
          </div>
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting) {
              setDeleteTarget(null);
            }
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label={`Delete ${deleteTarget.address}?`}
            className="w-full max-w-sm rounded-2xl border border-border-button-default bg-background-primary-default p-5 shadow-xl"
          >
            <h2 className="text-title-3-semibold text-text-primary">
              Delete group?
            </h2>
            <p className="mt-1.5 text-body-2-regular text-text-secondary">
              This permanently removes{" "}
              <span className="font-medium text-text-primary">
                {deleteTarget.address}
              </span>{" "}
              and its conversations, drafts, and scheduled messages. Members
              will lose access to this group.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                loading={deleting}
                leadingIcon={RiDeleteBinLine}
                onClick={() => void deleteGroup()}
              >
                Delete group
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
