import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { RiArrowLeftLine, RiArrowRightLine, RiCloseLine, RiCompass3Line } from "@remixicon/react";
import { useAuth } from "./AuthContext";
import { Button } from "../components/ui";

export interface TourStep {
  id: string;
  title: string;
  body: string;
  target?: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome to Postern",
    body: "A 30-second tour of your team inbox and all the new tools. Use Next and Back to move around.",
  },
  {
    id: "mailboxes",
    title: "Mailboxes & groups",
    body: "Pick a personal or shared group mailbox from the dropdown to switch context.",
    target: '[data-tour="sidebar-mailboxes"]',
  },
  {
    id: "search",
    title: "Find anything",
    body: "Search subjects, snippets and participants in the active mailbox.",
    target: '[data-tour="mail-search"]',
  },
  {
    id: "categories",
    title: "AI-sorted categories",
    body: "Primary is the default inbox view. Important, Social and Promotions show unread counts, while All mail and Spam live under Folders. Pick one to filter, or run Sort with AI on the current mailbox.",
    target: '[data-tour="sidebar-categories"]',
  },
  {
    id: "labels",
    title: "Your own labels",
    body: "Create colour-coded labels, then file any thread under them from the thread view. Click a label here to filter the inbox.",
    target: '[data-tour="sidebar-labels"]',
  },
  {
    id: "compose",
    title: "Compose, schedule & refine",
    body: "Use the rich editor for formatting, links and images, attach files, pick a signature, schedule it for later, or ask AI to refine the draft. Drafts save automatically.",
    target: '[data-tour="compose-button"]',
  },
  {
    id: "scheduled",
    title: "Scheduled sending",
    body: "Messages waiting to go out live here. You can review and cancel them before they send; sent mail leaves the queue and stays in its thread.",
    target: '[data-tour="sidebar-scheduled"]',
  },
  {
    id: "contacts",
    title: "Contacts",
    body: "Manage your team address book. Recipients autocomplete as you type in the composer.",
    target: '[data-tour="sidebar-contacts"]',
  },
  {
    id: "settings",
    title: "Settings & AI provider",
    body: "Open the Settings modal for signatures, labels, notifications, appearance and AI. Owners can connect any OpenAI-compatible API with a URL, key and model.",
    target: '[data-tour="sidebar-settings"]',
  },
  {
    id: "done",
    title: "You're all set",
    body: "You can replay this tour any time from the sidebar. Enjoy Postern!",
  },
];

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function toVisibleRect(r: DOMRect): Rect | null {
  const inView =
    r.width > 0 &&
    r.height > 0 &&
    r.right > 0 &&
    r.bottom > 0 &&
    r.left < window.innerWidth &&
    r.top < window.innerHeight;
  if (!inView) return null;
  return { top: r.top, left: r.left, width: r.width, height: r.height };
}

interface TourState {
  startTour: () => void;
  active: boolean;
}

const TourContext = createContext<TourState | null>(null);

function tourStorageKey(userId: string): string {
  return `postern-tour-done:${userId}`;
}

export function TourProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({
    w: typeof window !== "undefined" ? window.innerWidth : 1280,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  });
  const autoStarted = useRef(false);

  const finish = useCallback(() => {
    setActive(false);
    setRect(null);
    if (user) localStorage.setItem(tourStorageKey(user.id), "1");
  }, [user]);

  const startTour = useCallback(() => {
    autoStarted.current = true;
    navigate("/");
    setIndex(0);
    setActive(true);
  }, [navigate]);

  useEffect(() => {
    if (authLoading || !user || autoStarted.current) return;
    if (location.pathname !== "/") return;
    if (localStorage.getItem(tourStorageKey(user.id))) return;
    const t = window.setTimeout(() => {
      autoStarted.current = true;
      setIndex(0);
      setActive(true);
    }, 900);
    return () => window.clearTimeout(t);
  }, [authLoading, user, location.pathname]);

  useEffect(() => {
    if (!active) return;
    const step = TOUR_STEPS[index];
    if (!step?.target) {
      setRect(null);
      return;
    }
    let cancelled = false;
    let attempts = 0;
    let retry: number | undefined;
    const isSidebarTarget = Boolean(step.target?.includes('data-tour="sidebar-'));
    const wantsDrawer = isSidebarTarget && window.innerWidth < 1024;
    window.dispatchEvent(
      new CustomEvent("postern:tour-sidebar", { detail: { open: wantsDrawer } }),
    );

    const scrollTargetIntoView = () => {
      const el = document.querySelector(step.target!) as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const margin = 20;
      const inView =
        r.width > 0 &&
        r.height > 0 &&
        r.top >= margin &&
        r.left >= margin &&
        r.bottom <= window.innerHeight - margin &&
        r.right <= window.innerWidth - margin;
      if (!inView) {
        el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
      }
    };

    const measure = () => {
      if (cancelled) return;
      const el = document.querySelector(step.target!) as HTMLElement | null;
      if (!el) {
        setRect(null);
        if (attempts < 18) {
          attempts++;
          retry = window.setTimeout(measure, 120);
        }
        return;
      }
      setRect(toVisibleRect(el.getBoundingClientRect()));
    };

    measure();
    const scrollTimers = [
      window.setTimeout(scrollTargetIntoView, wantsDrawer ? 380 : 80),
      window.setTimeout(scrollTargetIntoView, wantsDrawer ? 760 : 420),
    ];
    const snap = () => {
      const el = document.querySelector(step.target!) as HTMLElement | null;
      if (!el) return;
      setRect(toVisibleRect(el.getBoundingClientRect()));
    };
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      snap();
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", snap, true);
    const tracker = window.setInterval(snap, 350);
    const stopTracker = window.setTimeout(() => window.clearInterval(tracker), 2400);
    return () => {
      cancelled = true;
      if (retry) window.clearTimeout(retry);
      for (const timer of scrollTimers) window.clearTimeout(timer);
      window.clearInterval(tracker);
      window.clearTimeout(stopTracker);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", snap, true);
    };
  }, [active, index]);

  useEffect(() => {
    if (!active) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        finish();
      } else if (e.key === "ArrowRight") {
        if (index >= TOUR_STEPS.length - 1) finish();
        else setIndex((i) => Math.min(i + 1, TOUR_STEPS.length - 1));
      } else if (e.key === "ArrowLeft") {
        setIndex((i) => Math.max(i - 1, 0));
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active, index, finish]);

  const step = active ? TOUR_STEPS[index] : null;
  const isLast = index >= TOUR_STEPS.length - 1;
  const tooltipWidth = Math.min(360, viewport.w - 32);
  let tooltipTop = Math.round((viewport.h - 220) / 2);
  let tooltipLeft = Math.round((viewport.w - tooltipWidth) / 2);
  if (rect) {
    const below = rect.top + rect.height + 16;
    tooltipTop = below + 220 <= viewport.h ? below : Math.max(16, rect.top - 236);
    tooltipLeft = Math.round(
      Math.min(Math.max(16, rect.left), Math.max(16, viewport.w - tooltipWidth - 16))
    );
  }

  return (
    <TourContext.Provider value={{ startTour, active }}>
      {children}
      {active && step ? (
        <>
          <div className="fixed inset-0 z-[85]" aria-hidden />
          {rect ? (
            <div
              className="tour-highlight"
              style={{
                top: rect.top - 4,
                left: rect.left - 4,
                width: rect.width + 8,
                height: rect.height + 8,
              }}
            />
          ) : (
            <div className="tour-backdrop" aria-hidden />
          )}
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Product tour"
            className="tour-card-enter fixed z-[100] rounded-2xl border border-border-button-default bg-background-primary-default p-4 shadow-xl"
            style={{ top: tooltipTop, left: tooltipLeft, width: tooltipWidth }}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-lg bg-background-secondary-default text-text-primary">
                  <RiCompass3Line className="size-4" aria-hidden />
                </span>
                <span className="text-caption-1-medium uppercase tracking-[0.08em] text-text-tertiary">
                  Step {index + 1} of {TOUR_STEPS.length}
                </span>
              </div>
              <button
                onClick={finish}
                aria-label="Skip tour"
                className="rounded-lg p-1 text-foreground-icon-secondary hover:bg-background-secondary-hover"
              >
                <RiCloseLine className="size-4" aria-hidden />
              </button>
            </div>
            <h2 className="mt-3 text-title-3-semibold text-text-primary">{step.title}</h2>
            <p className="mt-1.5 text-body-regular text-text-secondary">{step.body}</p>
            <div className="mt-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {TOUR_STEPS.map((s, i) => (
                  <span
                    key={s.id}
                    className={
                      "h-1.5 rounded-full transition-all " +
                      (i === index
                        ? "w-4 bg-accent-600"
                        : "w-1.5 bg-background-tertiary-hover")
                    }
                  />
                ))}
              </div>
              <div className="flex items-center gap-2">
                {index > 0 ? (
                  <Button
                    variant="secondary"
                    size="small"
                    leadingIcon={RiArrowLeftLine}
                    onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  >
                    Back
                  </Button>
                ) : (
                  <Button variant="ghost" size="small" onClick={finish}>
                    Skip
                  </Button>
                )}
                <Button
                  size="small"
                  trailingIcon={isLast ? undefined : RiArrowRightLine}
                  onClick={() => {
                    if (isLast) finish();
                    else setIndex((i) => Math.min(i + 1, TOUR_STEPS.length - 1));
                  }}
                >
                  {isLast ? "Finish" : "Next"}
                </Button>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </TourContext.Provider>
  );
}

export function useTour(): TourState {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used within TourProvider");
  return ctx;
}
