import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  RiCheckboxCircleLine,
  RiCloseLine,
  RiErrorWarningLine,
  RiInformationLine,
} from "@remixicon/react";
import { cx } from "@/utils/cx";

export type ToastTone = "error" | "success" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastOptions {
  duration?: number;
  action?: ToastAction;
}

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
  action?: ToastAction;
}

interface ToastApi {
  error: (message: string, options?: ToastOptions) => void;
  success: (message: string, options?: ToastOptions) => void;
  info: (message: string, options?: ToastOptions) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_META: Record<
  ToastTone,
  { icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" | "false" }>; iconClass: string }
> = {
  error: { icon: RiErrorWarningLine, iconClass: "text-status-rose-text" },
  success: { icon: RiCheckboxCircleLine, iconClass: "text-status-lime-text" },
  info: { icon: RiInformationLine, iconClass: "text-foreground-icon-secondary" },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, number>());

  const dismiss = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer) {
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (tone: ToastTone, message: string, options?: ToastOptions) => {
      const id = nextId.current++;
      setToasts((prev) => [...prev.slice(-3), { id, tone, message, action: options?.action }]);
      const duration = options?.duration ?? (tone === "error" ? 6500 : 4500);
      if (duration > 0) {
        const timer = window.setTimeout(() => dismiss(id), duration);
        timers.current.set(id, timer);
      }
    },
    [dismiss]
  );

  const api = useMemo<ToastApi>(
    () => ({
      error: (message, options) => push("error", message, options),
      success: (message, options) => push("success", message, options),
      info: (message, options) => push("info", message, options),
    }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 top-3 z-[200] flex flex-col items-center gap-2 px-3 sm:inset-x-auto sm:right-5 sm:top-5 sm:items-end sm:px-0"
      >
        {toasts.map((t) => {
          const meta = TONE_META[t.tone];
          const Icon = meta.icon;
          return (
            <div
              key={t.id}
              role={t.tone === "error" ? "alert" : "status"}
              className={cx(
                "toast-card-enter pointer-events-auto flex w-full max-w-sm gap-2.5 rounded-xl border border-border-button-default bg-background-primary-default px-3.5 py-2.5 shadow-xl",
                t.action ? "items-start" : "items-center",
              )}
            >
              <Icon
                className={cx(
                  "size-4 shrink-0",
                  t.action && "mt-0.5",
                  meta.iconClass,
                )}
                aria-hidden
              />
              <div className="min-w-0 flex-1">
                <p className="break-words text-body-2-medium leading-snug text-text-primary">
                  {t.message}
                </p>
                {t.action && (
                  <button
                    type="button"
                    onClick={() => {
                      t.action?.onClick();
                      dismiss(t.id);
                    }}
                    className="mt-1.5 text-body-2-medium text-accent-600 underline underline-offset-2 hover:text-text-primary"
                  >
                    {t.action.label}
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Dismiss notification"
                className={cx(
                  "-me-1.5 flex size-7 shrink-0 items-center justify-center rounded-md text-foreground-icon-tertiary hover:bg-background-secondary-hover hover:text-foreground-icon-primary",
                  t.action && "-mt-0.5",
                )}
              >
                <RiCloseLine className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
