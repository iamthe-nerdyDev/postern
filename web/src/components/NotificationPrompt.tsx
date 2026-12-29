import { useEffect, useMemo, useRef, useState } from "react";
import {
  RiNotificationOffLine,
  RiCloseLine,
  RiNotification3Line,
  RiShareLine,
} from "@remixicon/react";
import { api } from "../lib/api";
import {
  PushPermissionError,
  ensureBrowserSubscription,
  getBrowserPushState,
} from "../lib/push";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useTour } from "../context/TourContext";
import { useSettings } from "../context/SettingsModal";
import { Button } from "./ui";

type PromptMode =
  | "default"
  | "not-subscribed"
  | "not-registered"
  | "wrong-user"
  | "blocked"
  | "needs-home-screen";

function dismissalKey(userId: string): string {
  return `postern-push-prompt-dismissed:${userId}`;
}

const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const ACTIONABLE: PromptMode[] = [
  "default",
  "not-subscribed",
  "not-registered",
  "wrong-user",
];

export function NotificationPrompt() {
  const { user, loginNonce } = useAuth();
  const { active: tourActive } = useTour();
  const { openSettings } = useSettings();
  const toast = useToast();

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PromptMode | null>(null);
  const [busy, setBusy] = useState(false);
  const lastLoginNonceRef = useRef(0);

  useEffect(() => {
    if (!user) {
      setOpen(false);
      setMode(null);
      return;
    }
    if (tourActive) {
      setOpen(false);
      return;
    }
    let cancelled = false;
    const loginEvent =
      loginNonce > 0 && lastLoginNonceRef.current !== loginNonce;

    const timer = window.setTimeout(async () => {
      try {
        const state = await getBrowserPushState();
        if (cancelled || !state.supported) return;

        let nextMode: PromptMode | null = null;
        if (state.needsHomeScreen) {
          nextMode = "needs-home-screen";
        } else if (state.permission === "denied") {
          nextMode = "blocked";
        } else if (state.subscription?.endpoint) {
          try {
            const status = await api.pushStatus(state.subscription.endpoint);
            if (cancelled) return;
            if (!status.registeredForUser) {
              nextMode = status.registered ? "wrong-user" : "not-registered";
            }
          } catch {
            nextMode = "not-subscribed";
          }
        } else if (state.permission === "granted") {
          nextMode = "not-subscribed";
        } else {
          nextMode = "default";
        }

        if (loginEvent) lastLoginNonceRef.current = loginNonce;
        if (!nextMode) {
          if (!cancelled) setOpen(false);
          return;
        }
        if (!loginEvent) {
          const dismissedAt = Number(
            localStorage.getItem(dismissalKey(user.id)) || "0",
          );
          if (dismissedAt > 0 && Date.now() - dismissedAt < DISMISS_TTL_MS) {
            if (!cancelled) setOpen(false);
            return;
          }
        }
        if (!cancelled) {
          setMode(nextMode);
          setOpen(true);
        }
      } catch {}
    }, 1100);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user?.id, loginNonce, tourActive]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") dismiss();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });

  const copy = useMemo(() => {
    const email = user?.email ?? "your account";
    switch (mode) {
      case "wrong-user":
        return {
          title: "Use notifications for this account?",
          body: `Notifications on this browser are currently linked to another account.`,
          action: "Use for this account",
          icon: RiNotification3Line,
        };
      case "not-registered":
        return {
          title: "Finish setting up notifications",
          body: `This browser has a notification subscription that isn't linked to ${email} yet.`,
          action: "Enable notifications",
          icon: RiNotification3Line,
        };
      case "not-subscribed":
        return {
          title: "Turn on notifications",
          body: `Notifications are allowed in this browser, but this device isn't set up for Postern yet.`,
          action: "Enable notifications",
          icon: RiNotification3Line,
        };
      case "blocked":
        return {
          title: "Notifications are blocked",
          body: "Allow notifications for this site in your browser settings, then reload Postern.",
          action: "Open notification settings",
          icon: RiNotificationOffLine,
        };
      case "needs-home-screen":
        return {
          title: "Add Postern to your Home Screen",
          body: "On iPhone and iPad, notifications work after tapping Share → Add to Home Screen and opening Postern from the Home Screen icon.",
          action: "Got it",
          icon: RiShareLine,
        };
      default:
        return {
          title: "Turn on notifications",
          body: `Get notified when new mail arrives for ${email}`,
          action: "Enable notifications",
          icon: RiNotification3Line,
        };
    }
  }, [mode, user?.email]);

  function dismiss() {
    if (user) {
      try {
        localStorage.setItem(dismissalKey(user.id), String(Date.now()));
      } catch {}
    }
    setOpen(false);
  }

  async function handlePrimary() {
    if (!mode || !user) return;
    if (mode === "blocked") {
      dismiss();
      openSettings("notifications");
      return;
    }
    if (mode === "needs-home-screen") {
      dismiss();
      return;
    }
    setBusy(true);
    try {
      const subscription = await ensureBrowserSubscription();
      await api.subscribePush(subscription);
      toast.success(`Notifications enabled for ${user.email} on this browser.`);
      setOpen(false);
    } catch (err) {
      if (err instanceof PushPermissionError) {
        if (err.permission === "denied") setMode("blocked");
        toast.error(err.message);
      } else {
        toast.error(
          err instanceof Error
            ? err.message
            : "Could not enable notifications.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (!open || !mode || !user) return null;
  const actionable = ACTIONABLE.includes(mode);
  const Icon = copy.icon;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-neutral-950/40 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Enable notifications"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-border-button-default bg-background-primary-default shadow-xl"
      >
        <div className="flex items-start gap-3 p-5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-background-secondary-default text-text-primary ring-1 ring-border-button-default">
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-title-3-semibold text-text-primary">
              {copy.title}
            </h2>
            <p className="mt-1.5 text-body-regular text-text-secondary">
              {copy.body}
            </p>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="Close notification prompt"
            className="-me-1 -mt-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary"
          >
            <RiCloseLine className="size-4" aria-hidden />
          </button>
        </div>
        <div className="flex flex-col-reverse gap-2 border-t border-separator-border bg-background-secondary-default/50 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-end">
          {actionable ? (
            <>
              <Button
                variant="secondary"
                onClick={dismiss}
                className="h-11 sm:h-auto"
              >
                Not now
              </Button>
              <Button
                onClick={handlePrimary}
                loading={busy}
                leadingIcon={RiNotification3Line}
                className="h-11 sm:h-auto"
              >
                {copy.action}
              </Button>
            </>
          ) : (
            <Button onClick={handlePrimary} className="h-11 sm:h-auto">
              {copy.action}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
