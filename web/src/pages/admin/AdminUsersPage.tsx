import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiUserAddLine,
  RiUser3Line,
  RiRefreshLine,
  RiKey2Line,
} from "@remixicon/react";
import { api, ApiError } from "../../lib/api";
import { queryKeys } from "../../lib/query";
import { useToast } from "../../context/ToastContext";
import { Badge, Button, Card, Field, Input, Select } from "../../components/ui";

function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");
}

function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let out = "";
  const arr = new Uint32Array(16);
  crypto.getRandomValues(arr);
  for (let i = 0; i < 16; i++) out += chars[arr[i] % chars.length];
  return out;
}

export function AdminUsersPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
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
  const users = usersQuery.data ?? [];
  const domain = settingsQuery.data?.sendingDomain ?? "";
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [localpart, setLocalpart] = useState("");
  const [localpartTouched, setLocalpartTouched] = useState(false);
  const [role, setRole] = useState<"member" | "owner">("member");
  const [password, setPassword] = useState("");

  async function refreshUsers() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.adminUsers });
  }

  useEffect(() => {
    if (localpartTouched) return;
    setLocalpart([firstName, lastName].filter(Boolean).map(slug).join("."));
  }, [firstName, lastName, localpartTouched]);

  async function createUser() {
    try {
      const created = await api.createUser({
        email: `${localpart}@${domain}`,
        firstName,
        lastName: lastName || undefined,
        role,
        password: password || undefined,
      });
      toast.success(
        `Created ${created.email} · temporary password: ${created.password}`,
        {
          duration: 15000,
        },
      );
      setFirstName("");
      setLastName("");
      setLocalpart("");
      setLocalpartTouched(false);
      setRole("member");
      setPassword("");
      await refreshUsers();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not create user",
      );
    }
  }

  async function resetPassword(id: string) {
    try {
      const r = await api.resetPassword(id);
      toast.success(`New password: ${r.password}`, { duration: 15000 });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not reset password",
      );
    }
  }

  async function toggleActive(u: any) {
    try {
      await api.setUserActive(u.id, !u.isActive);
      await refreshUsers();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not update user",
      );
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-display-4-medium text-text-primary">Users</h1>
        <p className="mt-1 text-body-regular text-text-secondary">
          Create people, reset passwords, and control who can sign in.
        </p>
      </div>

      <Card title="Create user" icon={RiUserAddLine}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="First name">
            <Input
              placeholder="Jane"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </Field>
          <Field label="Last name">
            <Input
              placeholder="Doe (optional)"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </Field>
          <Field label="Email address">
            <div className="flex items-center gap-1.5">
              <Input
                placeholder="jane.doe"
                value={localpart}
                onChange={(e) => {
                  setLocalpartTouched(true);
                  setLocalpart(slug(e.target.value));
                }}
              />
              <span className="shrink-0 text-body-medium text-text-tertiary">
                @{domain}
              </span>
            </div>
          </Field>
          <Field label="Role">
            <Select
              aria-label="User role"
              value={role}
              onChange={(e) => setRole(e.target.value as "member" | "owner")}
            >
              <option value="member">Member</option>
              <option value="owner">Owner</option>
            </Select>
          </Field>
          <Field label="Temporary password" className="sm:col-span-2">
            <div className="flex items-center gap-1.5">
              <Input
                placeholder="Leave blank to generate one"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <Button
                variant="secondary"
                className="shrink-0 h-9"
                size="small"
                leadingIcon={RiRefreshLine}
                onClick={() => setPassword(generatePassword())}
              >
                Generate
              </Button>
            </div>
          </Field>
        </div>
        <div className="mt-3 flex justify-end">
          <Button leadingIcon={RiUserAddLine} onClick={createUser}>
            Create user
          </Button>
        </div>
      </Card>

      {users.length === 0 ? null : (
        <Card title="Team" icon={RiUser3Line} flush>
          <div className="overflow-x-auto">
            <table className="w-full text-body-medium">
              <thead>
                <tr className="border-b border-separator-border text-start text-body-2-medium text-text-tertiary">
                  <th className="px-5 py-2.5 text-start font-normal">Name</th>
                  <th className="px-5 py-2.5 text-start font-normal">Email</th>
                  <th className="px-5 py-2.5 text-start font-normal">Role</th>
                  <th className="px-5 py-2.5 text-start font-normal">Status</th>
                  <th className="px-5 py-2.5 text-end font-normal">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr
                    key={u.id}
                    className="border-b border-separator-border last:border-0 hover:bg-background-secondary-hover"
                  >
                    <td className="px-5 py-3 text-text-primary whitespace-nowrap">
                      {u.firstName} {u.lastName ?? ""}
                    </td>
                    <td className="px-5 py-3 text-text-secondary">{u.email}</td>
                    <td className="px-5 py-3">
                      <Badge tone={u.role === "owner" ? "accent" : "neutral"}>
                        {u.role}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <Badge tone={u.isActive ? "good" : "bad"}>
                        {u.isActive ? "active" : "inactive"}
                      </Badge>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex items-center justify-end gap-3">
                        <button
                          onClick={() => resetPassword(u.id)}
                          className="inline-flex items-center gap-1 text-body-2-medium text-accent-600 hover:underline"
                        >
                          <RiKey2Line className="size-4" aria-hidden /> Reset
                        </button>
                        <button
                          onClick={() => toggleActive(u)}
                          className="text-body-2-medium text-text-tertiary hover:underline"
                        >
                          {u.isActive ? "Deactivate" : "Reactivate"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
