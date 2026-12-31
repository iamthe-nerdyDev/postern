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
import {
  Joyride,
  type ArrowRenderProps,
  type EventData,
  type Step,
} from "react-joyride";
import {
  RiArrowLeftLine,
  RiArrowRightLine,
  RiCheckLine,
  RiSkipForwardLine,
} from "@remixicon/react";
import { useAuth } from "./AuthContext";
import { useSidebar } from "./SidebarContext";
import { TourConfetti } from "../components/TourConfetti";
import { cx } from "@/utils/cx";

export interface TourStep {
  id: string;
  title: string;
  body: string;
  target?: string;
}

export const TOUR_STEPS: TourStep[] = [
  {
    id: "welcome",
    title: "Welcome! 🎉",
    body: "A quick look at your team inbox and the tools that keep it moving",
  },
  {
    id: "mailboxes",
    title: "Mailboxes & groups",
    body: "Switch between your personal inbox and shared group mailboxes here",
    target: '[data-tour="sidebar-mailboxes"]',
  },
  {
    id: "search",
    title: "Find anything",
    body: "Search subjects, snippets and people in the current mailbox",
    target: '[data-tour="mail-search"]',
  },
  {
    id: "categories",
    title: "AI-sorted categories",
    body: "Primary is your default view. Others are sorted automatically when AI is set up",
    target: '[data-tour="sidebar-categories"]',
  },
  {
    id: "labels",
    title: "Your own labels",
    body: "Create colour-coded labels, then file threads under them from any conversation",
    target: '[data-tour="sidebar-labels"]',
  },
  {
    id: "compose",
    title: "Compose, schedule & refine",
    body: "Format, attach files, schedule for later, or refine with AI",
    target: '[data-tour="compose-button"]',
  },
  {
    id: "scheduled",
    title: "Scheduled sending",
    body: "Review or cancel messages waiting to send here",
    target: '[data-tour="sidebar-scheduled"]',
  },
  {
    id: "contacts",
    title: "Contacts",
    body: "Manage your team address book. Recipients autocomplete as you type.",
    target: '[data-tour="sidebar-contacts"]',
  },
  {
    id: "settings",
    title: "Settings & AI provider",
    body: "Configure signatures, notifications, appearance and AI",
    target: '[data-tour="sidebar-settings"]',
  },
  {
    id: "done",
    title: "You're all set",
    body: "That's everything. Replay this tour any time from the sidebar",
  },
];

interface TourState {
  startTour: () => void;
  active: boolean;
}

const TourContext = createContext<TourState | null>(null);

function tourStorageKey(userId: string): string {
  return `postern-tour-done:${userId}`;
}

const MOBILE_BREAKPOINT = 1024;
let tourDrawerOpen = false;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function isVisibleElement(el: HTMLElement): boolean {
  for (
    let node: HTMLElement | null = el;
    node && node !== document.body;
    node = node.parentElement
  ) {
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return false;
  }

  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function findVisible(selector: string): HTMLElement | null {
  const matches = document.querySelectorAll<HTMLElement>(selector);
  for (const el of matches) {
    if (isVisibleElement(el)) return el;
  }

  return null;
}

/**
 * Sidebar and compose buttons are rendered twice (desktop + mobile drawer),
 * so return the one that is actually visible for the current viewport.
 */
function getStepTarget(step: TourStep): HTMLElement | null {
  if (!step.target) return null;
  if (step.id === "settings") {
    return (
      findVisible('[data-tour="sidebar-settings"]') ??
      findVisible('[data-tour="sidebar-account"]')
    );
  }

  return findVisible(step.target);
}

const STEP_SECTIONS: Record<string, string> = {
  categories: "categories",
  labels: "labels",
  scheduled: "folders",
  contacts: "folders",
  settings: "account",
};

async function prepareStep(step: TourStep) {
  if (typeof window === "undefined") return;
  const isMobile = window.innerWidth < MOBILE_BREAKPOINT;
  const wantsDrawer =
    isMobile && Boolean(step.target?.includes('data-tour="sidebar-'));
  const changed = tourDrawerOpen !== wantsDrawer;
  tourDrawerOpen = wantsDrawer;
  window.dispatchEvent(
    new CustomEvent("postern:tour-sidebar", {
      detail: { open: wantsDrawer },
    }),
  );
  if (isMobile && changed) await wait(350);

  const section = STEP_SECTIONS[step.id];
  if (section) {
    window.dispatchEvent(
      new CustomEvent("postern:tour-section", {
        detail: { section, open: true },
      }),
    );
    await wait(60);
  }
}

function closeTourDrawer() {
  if (!tourDrawerOpen) return;
  tourDrawerOpen = false;
  window.dispatchEvent(
    new CustomEvent("postern:tour-sidebar", { detail: { open: false } }),
  );
}

function TourArrow({ placement, base, size }: ArrowRenderProps) {
  const side = placement.split("-")[0];
  const horizontal = side === "top" || side === "bottom";
  const width = horizontal ? base : size;
  const height = horizontal ? size : base;
  const points =
    side === "top"
      ? `0,0 ${base / 2},${size} ${base},0`
      : side === "bottom"
        ? `${base},${size} ${base / 2},0 0,${size}`
        : side === "left"
          ? `0,0 ${size},${base / 2} 0,${base}`
          : `${size},${base} ${size},0 0,${base / 2}`;
  const edge =
    side === "top"
      ? `M0,0 L${base / 2},${size} L${base},0`
      : side === "bottom"
        ? `M0,${size} L${base / 2},0 L${base},${size}`
        : side === "left"
          ? `M0,0 L${size},${base / 2} L0,${base}`
          : `M${size},${base} L0,${base / 2} L${size},0`;

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      style={{ display: "block", overflow: "visible" }}
    >
      <polygon points={points} fill="var(--color-background-primary-default)" />
      <path
        d={edge}
        fill="none"
        stroke="var(--color-border-button-default)"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </svg>
  );
}

const joyrideSteps: Step[] = TOUR_STEPS.map((step, index) => ({
  id: step.id,
  target: step.target ? () => getStepTarget(step) : "body",
  content: (
    <div className="flex flex-col gap-5.5">
      <div className="flex items-center gap-1 pe-6" aria-hidden>
        {TOUR_STEPS.map((item, dotIndex) => (
          <span
            key={item.id}
            className={cx(
              "h-1.5 rounded-full transition-all",
              dotIndex === index
                ? "w-4 bg-accent-600"
                : "w-1.5 bg-background-tertiary-hover",
            )}
          />
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <h3 className="text-title-3-semibold text-text-primary">
          {step.title}
        </h3>
        <p className="text-body-2-regular text-text-secondary">{step.body}</p>
      </div>
    </div>
  ),
  placement: step.target ? "auto" : "center",
  buttons: ["back", "close", "primary", "skip"],
  closeButtonAction: "close",
  arrowBase: 24,
  arrowSize: 12,
  before: () => prepareStep(step),
}));

export function TourProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const { setCollapsed: setSidebarCollapsed } = useSidebar();
  const location = useLocation();
  const navigate = useNavigate();
  const [isRunning, setIsRunning] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const autoStarted = useRef(false);

  const finish = useCallback(() => {
    setIsRunning(false);
    setStepIndex(0);
    closeTourDrawer();
    if (user) localStorage.setItem(tourStorageKey(user.id), "1");
  }, [user]);

  const startTour = useCallback(() => {
    autoStarted.current = true;
    navigate("/");
    if (window.innerWidth >= MOBILE_BREAKPOINT) setSidebarCollapsed(false);
    setStepIndex(0);
    setIsRunning(true);
  }, [navigate, setSidebarCollapsed]);

  // Auto-start on first visit after auth.
  useEffect(() => {
    if (authLoading || !user || autoStarted.current) return;
    if (location.pathname !== "/") return;
    if (localStorage.getItem(tourStorageKey(user.id))) return;
    const t = window.setTimeout(() => {
      autoStarted.current = true;
      if (window.innerWidth >= MOBILE_BREAKPOINT) setSidebarCollapsed(false);
      setStepIndex(0);
      setIsRunning(true);
    }, 900);
    return () => window.clearTimeout(t);
  }, [authLoading, user, location.pathname, setSidebarCollapsed]);

  // Sidebar-targeted steps need the desktop sidebar expanded.
  useEffect(() => {
    if (!isRunning) return;
    const step = TOUR_STEPS[stepIndex];
    if (!step?.target?.includes('data-tour="sidebar-')) return;
    if (window.innerWidth >= MOBILE_BREAKPOINT) setSidebarCollapsed(false);
  }, [isRunning, stepIndex, setSidebarCollapsed]);

  const handleEvent = useCallback(
    (data: EventData) => {
      const { type, action, index } = data;
      if (type === "tour:end" || action === "close" || action === "skip") {
        finish();
        return;
      }
      if (type !== "step:after") return;
      if (action === "next") {
        if (index >= TOUR_STEPS.length - 1) finish();
        else setStepIndex(index + 1);
      } else if (action === "prev") {
        setStepIndex(Math.max(0, index - 1));
      }
    },
    [finish],
  );

  return (
    <TourContext.Provider value={{ startTour, active: isRunning }}>
      {children}
      {isRunning && stepIndex === TOUR_STEPS.length - 1 && <TourConfetti />}
      <Joyride
        steps={joyrideSteps}
        stepIndex={stepIndex}
        run={isRunning}
        onEvent={handleEvent}
        continuous
        arrowComponent={TourArrow}
        locale={{
          back: (
            <span className="inline-flex items-center justify-center">
              <RiArrowLeftLine className="size-4" aria-hidden />
              <span className="sr-only">Back</span>
            </span>
          ),
          close: "Close",
          last: (
            <span className="inline-flex items-center justify-center">
              <RiCheckLine className="size-4" aria-hidden />
              <span className="sr-only">Finish</span>
            </span>
          ),
          next: (
            <span className="inline-flex items-center justify-center">
              <RiArrowRightLine className="size-4" aria-hidden />
              <span className="sr-only">Next</span>
            </span>
          ),
          skip: (
            <span className="inline-flex items-center justify-center">
              <RiSkipForwardLine className="size-4" aria-hidden />
              <span className="sr-only">Skip</span>
            </span>
          ),
        }}
        styles={{
          floater: {
            filter: "none",
          },
          tooltip: {
            width: "min(22rem, calc(100vw - 2rem))",
            borderRadius: "20px",
            border: "1px solid var(--color-border-button-default)",
            backgroundColor: "var(--color-background-primary-default)",
            color: "var(--color-text-primary)",
            padding: "1.5rem",
            fontFamily: "var(--font-body)",
          },
          tooltipContainer: {
            textAlign: "start",
            lineHeight: 1.4,
          },
          tooltipContent: {
            paddingTop: 0,
            paddingBottom: 0,
          },
          tooltipFooter: {
            alignItems: "center",
            display: "flex",
            justifyContent: "flex-end",
            gap: "0.5rem",
            marginTop: "1.25rem",
          },
          tooltipFooterSpacer: {
            flex: 1,
            display: "flex",
          },
          overlay: {
            backgroundColor:
              "color-mix(in srgb, var(--color-neutral-950) 45%, transparent)",
          },
          spotlight: {
            stroke: "var(--color-accent-500)",
            strokeWidth: 2,
          },
          buttonPrimary: {
            alignItems: "center",
            background: "var(--gradient-button-primary-default)",
            border: "none",
            borderRadius: "9999px",
            color: "var(--color-white)",
            cursor: "pointer",
            display: "inline-flex",
            fontFamily: "var(--font-body)",
            fontSize: "0.875rem",
            fontWeight: 500,
            height: "2.5rem",
            justifyContent: "center",
            lineHeight: 1,
            padding: 0,
            width: "2.5rem",
          },
          buttonBack: {
            alignItems: "center",
            backgroundColor: "var(--color-background-secondary-default)",
            border: "1px solid var(--color-border-button-default)",
            borderRadius: "9999px",
            color: "var(--color-text-primary)",
            cursor: "pointer",
            display: "inline-flex",
            fontFamily: "var(--font-body)",
            fontSize: "0.875rem",
            fontWeight: 500,
            height: "2.5rem",
            justifyContent: "center",
            lineHeight: 1,
            margin: 0,
            padding: 0,
            width: "2.5rem",
          },
          buttonSkip: {
            alignItems: "center",
            background: "transparent",
            border: "1px solid var(--color-border-button-default)",
            borderRadius: "9999px",
            color: "var(--color-text-secondary)",
            cursor: "pointer",
            display: "inline-flex",
            fontFamily: "var(--font-body)",
            fontSize: "0.875rem",
            fontWeight: 500,
            height: "2.5rem",
            justifyContent: "center",
            lineHeight: 1,
            padding: 0,
            width: "2.5rem",
          },
          buttonClose: {
            color: "var(--color-text-tertiary)",
            background: "transparent",
            border: "none",
            padding: 0,
            width: "0.75rem",
            height: "0.75rem",
            cursor: "pointer",
            position: "absolute",
            top: "1.25rem",
            right: "auto",
            insetInlineEnd: "1.25rem",
          },
        }}
      />
    </TourContext.Provider>
  );
}

export function useTour(): TourState {
  const ctx = useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used within TourProvider");
  return ctx;
}
