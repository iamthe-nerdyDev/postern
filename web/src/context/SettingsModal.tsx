import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  RiUser3Line,
  RiNotification3Line,
  RiQuillPenLine,
  RiSmartphoneLine,
  RiCloseLine,
  RiAddLine,
  RiDeleteBinLine,
  RiLockLine,
  RiPriceTag3Line,
  RiSparklingLine,
  RiRobot2Line,
  RiEditLine,
  RiRefreshLine,
  RiSaveLine,
  RiSendPlaneLine,
  RiFingerprintLine,
  RiNotificationOffLine,
  RiComputerLine,
  RiTabletLine,
  RiDeviceLine,
  RiLogoutBoxRLine,
} from "@remixicon/react";
import {
  api,
  ApiError,
  type AiSettings,
  type AuthSession,
  type Mailbox,
  type Passkey,
  type Signature,
} from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAuth } from "./AuthContext";
import { useLabels } from "./LabelsContext";
import { useAiStatus } from "./AiStatusContext";
import { useToast } from "./ToastContext";
import { AlertDialog } from "@/components/base/modal/modal";
import { Badge, Button, Card, Input, Switch, Select } from "../components/ui";
import { RichTextEditor } from "../components/RichTextEditor";
import { useTheme } from "../lib/theme";
import {
  disableBrowserPush,
  ensureBrowserSubscription,
  getBrowserPushState,
  pushSupported,
} from "../lib/push";
import { LABEL_COLORS, labelColor } from "../lib/labels";
import { describeSessionDevice } from "../lib/sessions";
import { EmptyIllustration } from "../components/EmptyIllustration";
import {
  passkeyErrorMessage,
  passkeysSupported,
  registerPasskey,
} from "../lib/passkeys";
import { cx } from "@/utils/cx";

type SectionId =
  | "profile"
  | "sessions"
  | "notifications"
  | "sync"
  | "labels"
  | "signatures"
  | "ai"
  | "appearance";

const sections: {
  id: SectionId;
  label: string;
  icon: React.ComponentType<{
    className?: string;
    "aria-hidden"?: boolean | "true" | "false";
  }>;
}[] = [
  { id: "profile", label: "Profile", icon: RiUser3Line },
  { id: "sessions", label: "Sessions", icon: RiComputerLine },
  { id: "notifications", label: "Notifications", icon: RiNotification3Line },
  { id: "sync", label: "Mail sync", icon: RiRefreshLine },
  { id: "labels", label: "Labels", icon: RiPriceTag3Line },
  { id: "signatures", label: "Signatures", icon: RiQuillPenLine },
  { id: "ai", label: "AI", icon: RiSparklingLine },
  { id: "appearance", label: "Appearance", icon: RiSmartphoneLine },
];

function isSectionId(value: string | null | undefined): value is SectionId {
  return Boolean(value && sections.some((s) => s.id === value));
}

const SettingsContext = createContext<{
  openSettings: (section?: string) => void;
} | null>(null);

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error("useSettings must be used within SettingsProvider");
  return ctx;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(location.pathname === "/settings");
  const [section, setSection] = useState<SectionId>("profile");

  useEffect(() => {
    if (!user) setOpen(false);
  }, [user]);

  useEffect(() => {
    if (location.pathname === "/settings") {
      const s = new URLSearchParams(location.search).get("section");
      if (isSectionId(s)) setSection(s);
      setOpen(true);
    }
  }, [location.pathname, location.search]);

  function close() {
    setOpen(false);
    if (location.pathname === "/settings") navigate("/");
  }

  function openSettings(next?: string) {
    if (isSectionId(next)) setSection(next);
    setOpen(true);
  }

  return (
    <SettingsContext.Provider value={{ openSettings }}>
      {children}
      {open ? <SettingsModal onClose={close} initialSection={section} /> : null}
    </SettingsContext.Provider>
  );
}

function SettingsModal({
  onClose,
  initialSection,
}: {
  onClose: () => void;
  initialSection?: SectionId;
}) {
  const [active, setActive] = useState<SectionId>(initialSection ?? "profile");
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (initialSection) setActive(initialSection);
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
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="mx-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl sm:max-h-[calc(100dvh-4rem)]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-separator-border px-5 py-3.5">
          <div>
            <h2 className="text-title-3-semibold text-text-primary">
              Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1.5 text-foreground-icon-secondary hover:bg-background-secondary-hover"
          >
            <RiCloseLine className="size-5" aria-hidden />
          </button>
        </header>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 sm:gap-5 sm:p-5 lg:grid-cols-[190px_minmax(0,1fr)] lg:gap-7">
          <div className="flex flex-col gap-1.5 lg:hidden">
            <label
              htmlFor="settings-section-select"
              className="text-caption-1-medium uppercase tracking-[0.06em] text-text-tertiary"
            >
              Section
            </label>
            <Select
              id="settings-section-select"
              aria-label="Settings section"
              value={active}
              onChange={(e) => setActive(e.target.value as SectionId)}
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
            aria-label="Settings sections"
            className="hidden lg:flex lg:flex-col lg:self-start"
          >
            {sections.map((s) => (
              <button
                key={s.id}
                onClick={() => setActive(s.id)}
                aria-current={active === s.id ? "page" : undefined}
                className={cx(
                  "flex h-11 min-w-0 items-center gap-2 rounded-lg px-2.5 text-body-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-border-focus-ring lg:h-9 lg:px-2.5",
                  active === s.id
                    ? "bg-background-secondary-default text-text-primary"
                    : "text-text-secondary hover:bg-background-secondary-default hover:text-text-primary",
                )}
              >
                <s.icon
                  className={cx(
                    "size-[18px]",
                    active === s.id
                      ? "text-foreground-icon-primary"
                      : "text-foreground-icon-tertiary",
                  )}
                  aria-hidden
                />
                {s.label}
              </button>
            ))}
          </nav>

          <div className="flex min-w-0 flex-col gap-4">
            {active === "profile" && <ProfileSection />}
            {active === "sessions" && <SessionsSection onClose={onClose} />}
            {active === "notifications" && <NotificationsSection />}
            {active === "sync" && <SyncSection />}
            {active === "labels" && <LabelsSection />}
            {active === "signatures" && <SignaturesSection />}
            {active === "ai" && <AiSection />}
            {active === "appearance" && <AppearanceSection />}
          </div>
        </div>

        <footer className="flex items-center justify-end border-t border-separator-border px-5 py-3">
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        </footer>
      </div>
    </div>
  );
}

function ProfileSection() {
  const { user } = useAuth();
  const toast = useToast();
  const [showPassword, setShowPassword] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  async function changePassword() {
    try {
      await api.changePassword(current, next);
      toast.success("Password updated.");
      setCurrent("");
      setNext("");
      setShowPassword(false);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not change password",
      );
    }
  }

  return (
    <>
      <Card title="Your account" icon={RiUser3Line}>
        <div className="flex flex-col gap-2">
          <div>
            <p className="text-body-medium text-text-primary">
              {user?.firstName} {user?.lastName ?? ""}
            </p>
            <p className="text-body-2-regular text-text-tertiary">
              {user?.email}
            </p>
          </div>
          <Button
            variant="secondary"
            leadingIcon={RiLockLine}
            onClick={() => setShowPassword((v) => !v)}
            className="w-fit"
          >
            Change password
          </Button>
        </div>
      </Card>

      {showPassword && (
        <Card title="Change password" icon={RiLockLine}>
          <div className="flex flex-col gap-3">
            <Input
              type="password"
              placeholder="Current password"
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
            <Input
              type="password"
              placeholder="New password (min 10 characters)"
              value={next}
              onChange={(e) => setNext(e.target.value)}
            />
            <div className="flex justify-end">
              <Button onClick={changePassword}>Save password</Button>
            </div>
          </div>
        </Card>
      )}

      <PasskeysCard />
    </>
  );
}

function formatSessionDate(value: string): string | null {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function sessionDetails(session: AuthSession): string {
  const created = formatSessionDate(session.createdAt);
  const parts = [created ? `Created ${created}` : null];
  if (session.ip) parts.push(`IP ${session.ip}`);
  return parts.filter((p) => !!p).join(" · ");
}

function SyncSection() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const mailboxesQuery = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const mailboxes = mailboxesQuery.data ?? [];

  async function syncMailbox(mailbox: Mailbox) {
    if (syncingId) return;
    setSyncingId(mailbox.id);
    try {
      const result = await api.syncMailbox(mailbox.id);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: queryKeys.threads(mailbox.id),
        }),
        queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes }),
        queryClient.invalidateQueries({ queryKey: ["thread"] }),
        queryClient.invalidateQueries({ queryKey: ["messages"] }),
      ]);

      const more = result.hasMore
        ? " More history is available — run it again to continue."
        : "";
      const noun = result.imported === 1 ? "message" : "messages";
      if (result.failed > 0) {
        const message = `Synced ${result.imported} past ${noun} for ${mailbox.address}; ${result.failed} failed.${more}`;
        toast.info(message);
      } else if (result.imported === 0) {
        const message = result.hasMore
          ? `${mailbox.address} is up to date so far.${more}`
          : `${mailbox.address} is already up to date.`;

        toast.success(message);
      } else {
        const message = `Synced ${result.imported} past ${noun} for ${mailbox.address}.${more}`;
        toast.success(message);
      }
    } catch (err) {
      const message =
        err instanceof ApiError
          ? err.message
          : "Could not sync past messages for this mailbox.";

      toast.error(message);
    } finally {
      setSyncingId(null);
    }
  }

  return (
    <Card title="Sync past mail" icon={RiRefreshLine} flush>
      {mailboxesQuery.isPending ? (
        <div
          role="status"
          aria-label="Loading mailboxes"
          className="flex flex-col gap-3 p-4"
        >
          {[0, 1].map((item) => (
            <div key={item} className="flex items-center gap-3">
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="h-3.5 w-36 max-w-full animate-pulse rounded bg-background-secondary-default" />
                <div className="h-3 w-52 max-w-full animate-pulse rounded bg-background-secondary-default" />
              </div>
              <div className="h-9 w-24 shrink-0 animate-pulse rounded-lg bg-background-secondary-default" />
            </div>
          ))}
        </div>
      ) : mailboxesQuery.isError ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <p className="text-body-2-regular text-text-secondary">
            Could not load mailboxes.
          </p>
          <Button
            variant="secondary"
            size="small"
            loading={mailboxesQuery.isFetching}
            onClick={() => void mailboxesQuery.refetch()}
          >
            Try again
          </Button>
        </div>
      ) : mailboxes.length === 0 ? (
        <p className="px-4 py-4 text-body-2-regular text-text-secondary">
          No mailboxes available to sync.
        </p>
      ) : (
        <ul className="divide-y divide-separator-border">
          {mailboxes.map((mailbox) => {
            const busy = syncingId === mailbox.id;
            return (
              <li
                key={mailbox.id}
                className="flex flex-col gap-3 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 flex-1">
                  <span className="min-w-0 break-words text-body-medium text-text-primary">
                    {mailbox.displayName || mailbox.address}
                  </span>

                  {mailbox.displayName &&
                  mailbox.displayName !== mailbox.address ? (
                    <p className="mt-0.5 break-all text-caption-1-medium text-text-tertiary">
                      {mailbox.address}
                    </p>
                  ) : null}
                </div>
                <Button
                  variant="secondary"
                  size="small"
                  leadingIcon={RiRefreshLine}
                  loading={busy}
                  disabled={Boolean(syncingId) && !busy}
                  onClick={() => void syncMailbox(mailbox)}
                  className="w-full shrink-0 sm:w-auto"
                >
                  {busy ? "Syncing…" : "Sync"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function SessionsSection({ onClose }: { onClose: () => void }) {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [revokeAllOpen, setRevokeAllOpen] = useState(false);

  const sessionsQuery = useQuery({
    queryKey: queryKeys.sessions,
    queryFn: async () => (await api.sessions()).sessions,
    staleTime: 0,
  });
  const sessions = sessionsQuery.data ?? [];
  const otherSessions = sessions.filter((session) => !session.current);
  const busy = revokingId !== null || signingOut;

  async function revoke(session: AuthSession) {
    setRevokingId(session.id);
    try {
      await api.revokeSession(session.id);
      queryClient.setQueryData<AuthSession[]>(queryKeys.sessions, (prev = []) =>
        prev.filter((item) => item.id !== session.id),
      );
      toast.success("Session revoked.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not revoke this session.",
      );
    } finally {
      setRevokingId(null);
    }
  }

  async function revokeOthers() {
    try {
      const result = await api.revokeOtherSessions();
      queryClient.setQueryData<AuthSession[]>(queryKeys.sessions, (prev = []) =>
        prev.filter((session) => session.current),
      );
      if (result.revoked > 0) {
        toast.success(
          `Signed out ${result.revoked} other session${result.revoked === 1 ? "" : "s"}.`,
        );
      } else {
        toast.info("No other sessions were active.");
      }
      await queryClient.invalidateQueries({ queryKey: queryKeys.sessions });
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not sign out other sessions.",
      );
      throw err;
    }
  }

  async function signOutCurrent() {
    setSigningOut(true);
    try {
      await logout();
    } catch {
      // AuthContext clears local state even if the request cannot reach the server.
    }
    onClose();
    navigate("/login", { replace: true });
  }

  return (
    <>
      <Card
        title="Active sessions"
        icon={RiComputerLine}
        flush
        action={
          sessionsQuery.isSuccess && otherSessions.length > 0 ? (
            <Button
              variant="secondary"
              leadingIcon={RiLogoutBoxRLine}
              disabled={busy}
              onClick={() => setRevokeAllOpen(true)}
            >
              Sign out others
            </Button>
          ) : undefined
        }
      >
        <>
          {sessionsQuery.isPending ? (
            <div
              role="status"
              aria-label="Loading sessions"
              className="flex flex-col gap-3 p-4"
            >
              {[0, 1].map((item) => (
                <div key={item} className="flex items-center gap-3">
                  <div className="size-9 shrink-0 animate-pulse rounded-lg bg-background-secondary-default" />
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="h-3.5 w-36 max-w-full animate-pulse rounded bg-background-secondary-default" />
                    <div className="h-3 w-52 max-w-full animate-pulse rounded bg-background-secondary-default" />
                  </div>
                </div>
              ))}
            </div>
          ) : sessionsQuery.isError ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
              <p className="text-body-2-regular text-text-secondary">
                Could not load your sessions.
              </p>
              <Button
                variant="secondary"
                size="small"
                onClick={() => void sessionsQuery.refetch()}
              >
                Try again
              </Button>
            </div>
          ) : sessions.length === 0 ? (
            <p className="px-4 py-4 text-body-2-regular text-text-secondary">
              No active sessions.
            </p>
          ) : (
            <ul className="divide-y divide-separator-border">
              {sessions.map((session) => {
                const device = describeSessionDevice(session.userAgent);
                const DeviceIcon =
                  device.kind === "phone"
                    ? RiSmartphoneLine
                    : device.kind === "tablet"
                      ? RiTabletLine
                      : device.kind === "computer"
                        ? RiComputerLine
                        : RiDeviceLine;
                const details = sessionDetails(session);
                return (
                  <li
                    key={session.id}
                    className="flex items-center gap-3 px-4 py-3"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border-button-default bg-background-secondary-default">
                      <DeviceIcon
                        className="size-[18px] text-foreground-icon-secondary"
                        aria-hidden
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-body-medium text-text-primary">
                          {device.label}
                        </span>
                        {session.current ? (
                          <Badge tone="good">This device</Badge>
                        ) : null}
                      </div>
                      <p
                        className="truncate text-caption-1-medium text-text-tertiary"
                        title={details}
                      >
                        {details}
                      </p>
                    </div>
                    {session.current ? (
                      <Button
                        variant="secondary"
                        size="small"
                        leadingIcon={RiLogoutBoxRLine}
                        loading={signingOut}
                        disabled={busy && !signingOut}
                        onClick={() => void signOutCurrent()}
                        aria-label="Sign out this device"
                        className="shrink-0"
                      >
                        Sign out
                      </Button>
                    ) : (
                      <Button
                        variant="secondary"
                        size="small"
                        loading={revokingId === session.id}
                        disabled={busy && revokingId !== session.id}
                        onClick={() => void revoke(session)}
                        aria-label={`Revoke session for ${device.label}`}
                        className="shrink-0"
                      >
                        Revoke
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      </Card>

      {revokeAllOpen ? (
        <AlertDialog
          isOpen={revokeAllOpen}
          onOpenChange={setRevokeAllOpen}
          title="Sign out other sessions?"
          description="This revokes access for every other signed-in device. You will stay signed in on this device."
          confirmLabel="Sign out others"
          pendingLabel="Signing out…"
          onConfirm={revokeOthers}
        />
      ) : null}
    </>
  );
}

function PasskeysCard() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const supported = passkeysSupported();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const passkeysQuery = useQuery({
    queryKey: queryKeys.passkeys,
    queryFn: async () => (await api.passkeys()).passkeys,
    staleTime: 60_000,
  });
  const passkeys = passkeysQuery.data ?? [];

  async function addPasskey() {
    setBusy(true);
    try {
      const passkey = await registerPasskey(name);
      queryClient.setQueryData<Passkey[]>(queryKeys.passkeys, (prev = []) => [
        ...prev,
        passkey,
      ]);
      toast.success("Passkey added.");
      setAdding(false);
      setName("");
      await queryClient.invalidateQueries({ queryKey: queryKeys.passkeys });
    } catch (err) {
      toast.error(passkeyErrorMessage(err, "Could not add passkey"));
    } finally {
      setBusy(false);
    }
  }

  async function removePasskey(id: string) {
    setDeletingId(id);
    try {
      await api.deletePasskey(id);
      queryClient.setQueryData<Passkey[]>(queryKeys.passkeys, (prev = []) =>
        prev.filter((p) => p.id !== id),
      );
      toast.success("Passkey removed.");
      await queryClient.invalidateQueries({ queryKey: queryKeys.passkeys });
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not remove passkey",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <Card
      title="Passkeys"
      icon={RiFingerprintLine}
      action={
        supported && !adding ? (
          <Button
            variant="secondary"
            size="small"
            leadingIcon={RiAddLine}
            onClick={() => setAdding(true)}
          >
            Add passkey
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        {passkeysQuery.isPending ? (
          <div className="h-16 animate-pulse rounded-lg bg-background-secondary-default" />
        ) : passkeys.length === 0 ? (
          <div className="flex flex-col items-center gap-1 rounded-xl border border-dashed border-border-button-default bg-background-secondary-default px-4 py-5 text-center">
            <EmptyIllustration
              variant="passkey"
              className="h-[120px] w-[160px]"
            />
            <p className="text-body-medium text-text-primary">
              No passkeys yet
            </p>
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-separator-border overflow-hidden rounded-lg border border-border-button-default">
            {passkeys.map((passkey) => (
              <li
                key={passkey.id}
                className="flex flex-wrap items-center gap-3 px-3 py-2.5"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-border-button-default bg-background-secondary-default">
                  <RiFingerprintLine
                    className="size-4 text-foreground-icon-secondary"
                    aria-hidden
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-body-2-medium text-text-primary">
                    {passkey.name}
                  </p>
                  <p className="truncate text-caption-1-medium text-text-tertiary">
                    {passkey.lastUsedAt
                      ? `Last used ${new Date(passkey.lastUsedAt).toLocaleDateString()}`
                      : "Never used"}
                  </p>
                </div>
                <Button
                  variant="secondary"
                  size="small"
                  className="text-[13px]!"
                  loading={deletingId === passkey.id}
                  onClick={() => removePasskey(passkey.id)}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}

        {adding ? (
          <form
            className="flex flex-col gap-2 rounded-lg border border-border-button-default bg-background-secondary-default p-3 sm:flex-row sm:items-center"
            onSubmit={(e) => {
              e.preventDefault();
              void addPasskey();
            }}
          >
            <Input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Passkey name (optional)"
              maxLength={80}
              className="bg-background-primary-default"
            />
            <div className="flex shrink-0 items-center gap-2">
              <Button type="submit" loading={busy}>
                Continue
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  setAdding(false);
                  setName("");
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        ) : null}

        {!supported ? (
          <p className="text-body-2-regular text-text-tertiary">
            Passkeys are not supported in this browser.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function NotificationsSection() {
  const { user } = useAuth();
  const toast = useToast();
  const [notifyCc, setNotifyCc] = useState(user?.notifyOnCc ?? true);
  const [supported, setSupported] = useState(() => pushSupported());
  const [needsHomeScreen, setNeedsHomeScreen] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [busy, setBusy] = useState<"enable" | "disable" | "test" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void getBrowserPushState().then((state) => {
      if (cancelled) return;
      setSupported(state.supported);
      setNeedsHomeScreen(state.needsHomeScreen);
      if (state.subscription) {
        setSubscribed(true);
        setEndpoint(state.subscription.endpoint);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function enable() {
    if (needsHomeScreen) {
      toast.info("Add Postern to your Home Screen first.");
      return;
    }
    if (!supported) {
      toast.error("Push notifications are not supported in this browser.");
      return;
    }
    setBusy("enable");
    try {
      const subscription = await ensureBrowserSubscription();
      await api.subscribePush(subscription);
      setSubscribed(true);
      setEndpoint(subscription.endpoint);
      toast.success("Notifications enabled on this device.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not enable notifications.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function disable() {
    setBusy("disable");
    try {
      const removedEndpoint = (await disableBrowserPush()) ?? endpoint;
      if (removedEndpoint) {
        await api.unsubscribePush(removedEndpoint);
      }
      setSubscribed(false);
      setEndpoint(null);
      toast.success("Notifications disabled on this device.");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Could not disable notifications.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    try {
      const r = await api.testPush();
      const failed = r.failed ?? 0;
      if (r.sent > 0 && failed === 0) {
        toast.success(
          `Test notification sent to ${r.sent} device${r.sent === 1 ? "" : "s"}.`,
        );
      } else if (r.sent > 0) {
        toast.info(
          `Sent to ${r.sent} device${r.sent === 1 ? "" : "s"}, but ${failed} failed.`,
        );
      } else if (failed > 0) {
        const detail = r.errors?.[0] ? ` (${r.errors[0]})` : "";
        toast.error(
          `Could not deliver to ${failed} subscribed device${failed === 1 ? "" : "s"}${detail}.`,
        );
      } else {
        toast.info("No devices are subscribed yet.");
      }
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not send test notification.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function toggleCc(value: boolean) {
    setNotifyCc(value);
    try {
      const res = await fetch("/api/auth/notify-on-cc", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notifyOnCc: value }),
      });
      if (!res.ok) throw new Error("Failed to update preference");
    } catch {
      setNotifyCc(!value);
      toast.error("Could not update email preferences.");
    }
  }

  return (
    <>
      <Card title="Push notifications" icon={RiNotification3Line}>
        <p className="mb-3 text-body-regular text-text-secondary">
          Install app or add to Home Screen to get started.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {subscribed ? (
            <Button
              variant="secondary"
              leadingIcon={RiCloseLine}
              onClick={disable}
              loading={busy === "disable"}
              disabled={busy !== null}
              className="h-10 sm:h-auto"
            >
              Disable notifications
            </Button>
          ) : (
            <Button
              leadingIcon={RiNotification3Line}
              onClick={enable}
              loading={busy === "enable"}
              disabled={busy !== null || !supported || needsHomeScreen}
              className="h-10 sm:h-auto"
            >
              Enable notifications
            </Button>
          )}
          <Button
            variant="secondary"
            onClick={test}
            loading={busy === "test"}
            disabled={busy !== null}
            className="h-10 sm:h-auto"
          >
            Send test notification
          </Button>
        </div>
      </Card>

      <Card title="Email preferences" icon={RiNotification3Line} flush>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-body-medium text-text-primary">
              Notify me when I am CC'd
            </p>
          </div>
          <Switch
            checked={notifyCc}
            onChange={toggleCc}
            label="Notify me when I am CC'd"
          />
        </div>
      </Card>

      <GroupNotificationsCard />
    </>
  );
}

function GroupNotificationsCard() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { data: mailboxData } = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    staleTime: 5 * 60_000,
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  const groups = (mailboxData ?? []).filter((m) => m.type === "group");

  async function toggleMute(mailbox: Mailbox, muted: boolean) {
    setBusyId(mailbox.id);
    try {
      await api.setMailboxMute(mailbox.id, muted);
      queryClient.setQueryData<Mailbox[]>(queryKeys.mailboxes, (prev = []) =>
        prev.map((m) => (m.id === mailbox.id ? { ...m, isMuted: muted } : m)),
      );
      toast.success(
        muted
          ? `Muted notifications for ${mailbox.displayName || mailbox.address}.`
          : `Unmuted notifications for ${mailbox.displayName || mailbox.address}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Could not update group notifications",
      );
    } finally {
      setBusyId(null);
    }
  }

  return groups.length === 0 ? null : (
    <Card title="Manage group notifications" icon={RiNotificationOffLine} flush>
      <>
        <div className="flex items-start gap-2 border-b border-separator-border px-4 py-3">
          <RiNotificationOffLine
            className="mt-0.5 size-4 shrink-0 text-foreground-icon-tertiary"
            aria-hidden
          />
          <p className="text-body-2-regular text-text-secondary">
            Turn a group off to stop push notifications for new mail sent to it.
            Messages still arrive in your inbox.
          </p>
        </div>

        <ul className="divide-y divide-separator-border">
          {groups.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between gap-4 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-body-medium text-text-primary">
                  {m.displayName || m.address}
                </p>
                <p className="truncate text-body-2-regular text-text-tertiary">
                  {m.address}
                </p>
              </div>

              <Switch
                checked={!m.isMuted}
                disabled={busyId === m.id}
                onChange={(checked) => void toggleMute(m, !checked)}
                label={`Notifications for ${m.displayName || m.address}`}
              />
            </li>
          ))}
        </ul>
      </>
    </Card>
  );
}

function LabelsSection() {
  const { labels, createLabel, updateLabel, deleteLabel } = useLabels();
  const toast = useToast();
  const [name, setName] = useState("");
  const [color, setColor] = useState("blue");
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  async function add() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await createLabel(name.trim(), color);
      setName("");
      setColor("blue");
      toast.success("Label created.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not create label",
      );
    } finally {
      setBusy(false);
    }
  }

  async function saveRename(id: string) {
    if (!editName.trim()) return;
    try {
      await updateLabel(id, { name: editName.trim() });
      setEditingId(null);
      setEditName("");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not rename label",
      );
    }
  }

  async function remove(id: string) {
    try {
      await deleteLabel(id);
      toast.success("Label deleted.");
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete label",
      );
    }
  }

  return (
    <>
      <Card title="Create a label" icon={RiPriceTag3Line}>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Label name, e.g. Clients"
            className="min-w-[180px] flex-1"
            onKeyDown={(e) => {
              if (e.key === "Enter") add();
            }}
          />
          <Button leadingIcon={RiAddLine} onClick={add} loading={busy}>
            Add label
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="me-1 text-body-2-regular text-text-tertiary">
            Colour
          </span>
          {LABEL_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-label={c.label}
              aria-pressed={color === c.id}
              onClick={() => setColor(c.id)}
              className={cx(
                "size-5 rounded-full outline-none ring-offset-2 ring-offset-background-primary-default transition-transform hover:scale-110",
                c.dot,
                color === c.id && "ring-2 ring-border-focus-ring",
              )}
            />
          ))}
        </div>
      </Card>

      {labels.length === 0 ? null : (
        <Card title="Your labels" icon={RiPriceTag3Line} flush>
          <ul className="divide-y divide-separator-border">
            {labels.map((label) => (
              <li
                key={label.id}
                className="flex flex-wrap items-center gap-2 px-4 py-2.5"
              >
                <span
                  className={cx(
                    "size-2.5 shrink-0 rounded-full",
                    labelColor(label.color).dot,
                  )}
                />
                {editingId === label.id ? (
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <Input
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="h-8 flex-1"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") saveRename(label.id);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                    <Button size="small" onClick={() => saveRename(label.id)}>
                      Save
                    </Button>
                    <Button
                      size="small"
                      variant="secondary"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-body-medium text-text-primary">
                      {label.name}
                    </span>
                    <div className="flex items-center gap-1">
                      {LABEL_COLORS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          aria-label={`Set ${label.name} to ${c.label}`}
                          onClick={() =>
                            updateLabel(label.id, { color: c.id }).catch(
                              () => {},
                            )
                          }
                          className={cx(
                            "size-3.5 rounded-full outline-none ring-offset-2 ring-offset-background-primary-default",
                            c.dot,
                            label.color === c.id &&
                              "ring-2 ring-border-focus-ring",
                          )}
                        />
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        setEditingId(label.id);
                        setEditName(label.name);
                      }}
                      aria-label={`Rename ${label.name}`}
                      className="rounded-md p-1.5 text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
                    >
                      <RiEditLine className="size-4" aria-hidden />
                    </button>
                    <button
                      onClick={() => remove(label.id)}
                      aria-label={`Delete ${label.name}`}
                      className="rounded-md p-1.5 text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive"
                    >
                      <RiDeleteBinLine className="size-4" aria-hidden />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function richTextHasContent(html: string): boolean {
  if (/<(img|hr|table|input|video)\b/i.test(html)) return true;
  return (
    html
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/g, " ")
      .trim().length > 0
  );
}

function SignaturesSection() {
  const queryClient = useQueryClient();
  const signaturesQuery = useQuery({
    queryKey: queryKeys.signatures,
    queryFn: async () => (await api.signatures()).signatures,
    staleTime: 5 * 60_000,
  });
  const signatures: Signature[] = signaturesQuery.data ?? [];
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [richHtml, setRichHtml] = useState("");
  const [isDefault, setIsDefault] = useState(false);
  const [useOnReplies, setUseOnReplies] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const toast = useToast();

  async function reloadSignatures() {
    await queryClient.invalidateQueries({ queryKey: queryKeys.signatures });
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setRichHtml("");
    setIsDefault(false);
    setUseOnReplies(false);
  }

  function startEdit(sig: Signature) {
    setEditingId(sig.id);
    setName(sig.name);
    setIsDefault(sig.isDefault);
    setUseOnReplies(sig.useOnReplies);
    setRichHtml(sig.html);
  }

  async function save() {
    if (!name.trim()) {
      toast.error("Give this signature a name, e.g. Work or Support.");
      return;
    }
    if (!richTextHasContent(richHtml)) {
      toast.error("Add some content to the signature.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        html: richHtml,
        isDefault,
        useOnReplies,
        data: null,
      };
      if (editingId) {
        const updated = await api.updateSignature(editingId, payload);
        queryClient.setQueryData<Signature[]>(
          queryKeys.signatures,
          (prev = []) =>
            prev.map((s) => {
              if (s.id === editingId) return updated;
              return payload.isDefault ? { ...s, isDefault: false } : s;
            }),
        );
        toast.success("Signature updated.");
      } else {
        const created = await api.createSignature(payload);
        queryClient.setQueryData<Signature[]>(
          queryKeys.signatures,
          (prev = []) => {
            const cleared = created.isDefault
              ? prev.map((s) => ({ ...s, isDefault: false }))
              : prev;
            return [...cleared, created];
          },
        );
        toast.success("Signature saved. It is now available in the composer.");
      }
      resetForm();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not save signature",
      );
    } finally {
      setSaving(false);
    }
  }

  async function makeDefault(sig: Signature) {
    setBusyId(sig.id);
    try {
      await api.updateSignature(sig.id, { isDefault: true });
      queryClient.setQueryData<Signature[]>(queryKeys.signatures, (prev = []) =>
        prev.map((s) => ({ ...s, isDefault: s.id === sig.id })),
      );
      toast.success(`"${sig.name}" is now your default signature.`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not update signature",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function testSignature(sig: Signature) {
    setBusyId(sig.id);
    try {
      await api.testSignature(sig.id);
      toast.success(`Test email with "${sig.name}" sent to your address.`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not send test email",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function remove(sig: Signature) {
    setBusyId(sig.id);
    try {
      await api.deleteSignature(sig.id);
      if (editingId === sig.id) resetForm();
      await reloadSignatures();
      toast.success(`Deleted "${sig.name}".`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not delete signature",
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      {signatures.length === 0 ? null : (
        <Card title="Your signatures" icon={RiQuillPenLine} flush>
          <ul className="divide-y divide-separator-border">
            {signatures.map((sig) => (
              <li
                key={sig.id}
                className="flex flex-wrap items-center gap-2 px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-body-medium text-text-primary">
                      {sig.name}
                    </span>
                    {sig.isDefault && <Badge tone="accent">Default</Badge>}
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => startEdit(sig)}
                      leadingIcon={RiEditLine}
                      className="h-8.5 rounded-lg"
                    >
                      Edit
                    </Button>
                    {!sig.isDefault && (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => makeDefault(sig)}
                        loading={busyId === sig.id}
                        className="h-8.5 rounded-lg"
                      >
                        Make default
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      size="xs"
                      leadingIcon={RiSendPlaneLine}
                      onClick={() => testSignature(sig)}
                      loading={busyId === sig.id}
                      className="h-8.5 rounded-lg"
                    >
                      Send test
                    </Button>
                    <button
                      type="button"
                      onClick={() => remove(sig)}
                      disabled={busyId === sig.id}
                      aria-label={`Delete ${sig.name}`}
                      className="flex size-9 items-center justify-center rounded-md text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-text-destructive disabled:opacity-50 sm:size-8"
                    >
                      <RiDeleteBinLine className="size-4" aria-hidden />
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card
        title={editingId ? "Edit signature" : "Create a signature"}
        icon={editingId ? RiEditLine : RiAddLine}
        action={
          editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="text-body-2-medium text-text-tertiary hover:text-text-primary hover:underline"
            >
              Cancel
            </button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="sig-name"
              className="text-body-medium text-text-primary"
            >
              Label
            </label>
            <Input
              id="sig-name"
              placeholder="e.g. Work or Support"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <RichTextEditor
              html={richHtml}
              onChange={(nextHtml) => setRichHtml(nextHtml)}
              uploadPurpose="signature"
              contentMinHeightClass="min-h-[140px]"
              ariaLabel="Signature content"
              onError={(message) => {
                if (message) toast.error(message);
              }}
              onUploadingChange={setUploading}
            />
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex items-center gap-2">
              <Switch
                checked={isDefault}
                onChange={setIsDefault}
                label="Default signature"
              />
              <span className="text-body-2-medium text-text-primary">
                Default signature
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                checked={useOnReplies}
                onChange={setUseOnReplies}
                label="Use on replies"
              />
              <span className="text-body-2-medium text-text-primary">
                Use on replies
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            {editingId && (
              <Button
                variant="secondary"
                onClick={resetForm}
                className="h-10 sm:h-auto"
              >
                Cancel
              </Button>
            )}
            <Button
              leadingIcon={RiSaveLine}
              onClick={save}
              loading={saving}
              disabled={uploading}
              className="h-10 sm:h-auto"
            >
              {editingId ? "Save changes" : "Add signature"}
            </Button>
          </div>
        </div>
      </Card>
    </>
  );
}

function AiSection() {
  const { user } = useAuth();
  const { status, refresh } = useAiStatus();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isOwner = user?.role === "owner";
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [apiUrl, setApiUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [busy, setBusy] = useState<"save" | "models" | "test" | null>(null);

  const settingsQuery = useQuery({
    queryKey: queryKeys.aiSettings,
    queryFn: () => api.aiSettings(),
    enabled: isOwner,
    staleTime: 60_000,
  });
  useEffect(() => {
    const s = settingsQuery.data;
    if (!s) return;
    setSettings(s);
    setApiUrl(s.apiUrl);
    setModel(s.model);
  }, [settingsQuery.data]);

  async function loadModels() {
    if (!apiUrl.trim()) {
      toast.error("Enter an API URL first.");
      return;
    }
    setBusy("models");
    try {
      const r = await api.aiModels({
        apiUrl: apiUrl.trim(),
        apiKey: apiKey.trim() || undefined,
      });
      setModels(r.models);
      if (r.models.length > 0) {
        toast.success(
          `Found ${r.models.length} models. Pick one below or keep typing.`,
        );
      } else {
        toast.info(
          "No models were returned. You can still enter a model ID manually.",
        );
      }
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not load models",
      );
    } finally {
      setBusy(null);
    }
  }

  async function save(clearApiKey = false) {
    if (!apiUrl.trim() || !model.trim()) {
      toast.error("API URL and model are required.");
      return;
    }
    setBusy("save");
    try {
      const saved = await api.saveAiSettings({
        apiUrl: apiUrl.trim(),
        model: model.trim(),
        apiKey: clearApiKey ? undefined : apiKey.trim() || undefined,
        clearApiKey,
      });
      setSettings(saved);
      queryClient.setQueryData(queryKeys.aiSettings, saved);
      setApiKey("");
      await refresh();
      toast.success(
        clearApiKey ? "Saved API key removed." : "AI settings saved.",
      );
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Could not save AI settings",
      );
    } finally {
      setBusy(null);
    }
  }

  async function test() {
    setBusy("test");
    try {
      const r = await api.aiTest();
      toast.success(`Connection OK — model replied "${r.reply}".`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Connection test failed",
      );
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {isOwner && (
        <>
          <Card title="Provider connection" icon={RiRobot2Line}>
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label
                  className="text-body-medium text-text-primary"
                  htmlFor="ai-api-url"
                >
                  API base url
                </label>
                <Input
                  id="ai-api-url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  className="text-body-medium text-text-primary"
                  htmlFor="ai-api-key"
                >
                  API key
                </label>
                <Input
                  id="ai-api-key"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    settings?.hasApiKey ? "******** saved" : "sk-********"
                  }
                  autoComplete="off"
                />

                {settings?.hasApiKey && (
                  <button
                    type="button"
                    onClick={() => save(true)}
                    className="text-start shrink-0 w-max text-body-2-medium text-text-tertiary underline hover:text-text-primary"
                  >
                    Reset saved key
                  </button>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  className="text-body-medium text-text-primary"
                  htmlFor="ai-model"
                >
                  Model
                </label>
                <div className="flex items-center gap-2">
                  <Input
                    id="ai-model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="gpt-4o-mini"
                    className="flex-1"
                  />
                  <Button
                    variant="secondary"
                    className="shrink-0"
                    leadingIcon={RiRefreshLine}
                    loading={busy === "models"}
                    onClick={loadModels}
                  >
                    Fetch models
                  </Button>
                </div>
                {models.length > 0 && (
                  <Select
                    value={models.includes(model) ? model : ""}
                    onChange={(e) => {
                      if (e.target.value) setModel(e.target.value);
                    }}
                    aria-label="Choose a model"
                  >
                    <option value="">
                      Choose from {models.length} models…
                    </option>
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  variant="secondary"
                  onClick={test}
                  loading={busy === "test"}
                  disabled={!status.configured}
                >
                  Test connection
                </Button>
                <Button onClick={() => save(false)} loading={busy === "save"}>
                  Save AI settings
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}
    </>
  );
}

function AppearanceSection() {
  const { dark, toggle } = useTheme();

  return (
    <>
      <Card title="Appearance" icon={RiSmartphoneLine} flush>
        <div className="flex items-center justify-between gap-4 px-4 py-3.5">
          <p className="text-body-medium text-text-primary">Dark mode</p>
          <Switch checked={dark} onChange={toggle} label="Dark mode" />
        </div>
      </Card>
    </>
  );
}
