import { useEffect, useRef, useState, type ReactNode } from "react";
import { RiLoader2Line } from "@remixicon/react";
import { cx } from "@/utils/cx";

const THRESHOLD = 64;
const MAX_PULL = 96;
const HOLD_HEIGHT = 48;

export function PullToRefresh({
  onRefresh,
  disabled = false,
  className,
  scrollClassName,
  children,
}: {
  onRefresh: () => Promise<unknown> | unknown;
  disabled?: boolean;
  className?: string;
  scrollClassName?: string;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const startYRef = useRef<number | null>(null);
  const pullingRef = useRef(false);
  const pullRef = useRef(0);
  const refreshingRef = useRef(false);
  const onRefreshRef = useRef(onRefresh);
  const disabledRef = useRef(disabled);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  onRefreshRef.current = onRefresh;
  disabledRef.current = disabled;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    function setPullValue(value: number) {
      pullRef.current = value;
      setPull(value);
    }

    function onTouchStart(event: TouchEvent) {
      if (disabledRef.current || refreshingRef.current) return;
      if (event.touches.length !== 1) return;
      if (el!.scrollTop > 0) return;
      startYRef.current = event.touches[0].clientY;
      pullingRef.current = false;
    }

    function onTouchMove(event: TouchEvent) {
      if (startYRef.current === null) return;
      if (disabledRef.current || refreshingRef.current) {
        startYRef.current = null;
        return;
      }
      if (event.touches.length !== 1) {
        startYRef.current = null;
        pullingRef.current = false;
        setPullValue(0);
        return;
      }
      const dy = event.touches[0].clientY - startYRef.current;
      if (dy <= 0 || el!.scrollTop > 0) {
        if (pullingRef.current) event.preventDefault();
        pullingRef.current = false;
        setPullValue(0);
        if (el!.scrollTop > 0) startYRef.current = null;
        return;
      }
      pullingRef.current = true;
      event.preventDefault();
      const resisted = Math.min(MAX_PULL, Math.sqrt(dy) * 7);
      setPullValue(resisted);
    }

    function finish() {
      if (startYRef.current === null) return;
      const shouldRefresh = pullingRef.current && pullRef.current >= THRESHOLD;
      startYRef.current = null;
      pullingRef.current = false;
      if (!shouldRefresh) {
        setPullValue(0);
        return;
      }
      refreshingRef.current = true;
      setRefreshing(true);
      setPullValue(HOLD_HEIGHT);
      Promise.resolve()
        .then(() => onRefreshRef.current())
        .catch(() => {})
        .finally(() => {
          refreshingRef.current = false;
          setRefreshing(false);
          setPullValue(0);
        });
    }

    function onTouchCancel() {
      startYRef.current = null;
      pullingRef.current = false;
      if (!refreshingRef.current) setPullValue(0);
    }

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", finish, { passive: true });
    el.addEventListener("touchcancel", onTouchCancel, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", finish);
      el.removeEventListener("touchcancel", onTouchCancel);
    };
  }, []);

  const translate = refreshing ? HOLD_HEIGHT : pull;
  const progress = Math.min(1, pull / THRESHOLD);

  return (
    <div
      className={cx(
        "relative flex min-h-0 flex-1 flex-col overflow-hidden",
        className,
      )}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-center overflow-hidden text-text-secondary"
        style={{ height: translate }}
      >
        <div className="flex items-center gap-1.5 text-caption-1-medium">
          <RiLoader2Line
            className={cx(
              "size-3.5 text-foreground-icon-tertiary",
              refreshing && "animate-spin",
            )}
            style={
              refreshing
                ? undefined
                : { transform: `rotate(${Math.round(progress * 180)}deg)` }
            }
            aria-hidden
          />
          <span>
            {refreshing
              ? "Refreshing…"
              : pull >= THRESHOLD
                ? "Release to refresh"
                : "Pull to refresh"}
          </span>
        </div>
      </div>
      <div
        ref={scrollRef}
        className={cx(
          "min-h-0 flex-1 overflow-y-auto overscroll-contain",
          scrollClassName,
        )}
        style={{
          transform: translate > 0 ? `translateY(${translate}px)` : undefined,
          transition: pullingRef.current ? "none" : "transform 200ms ease",
        }}
      >
        {children}
      </div>
    </div>
  );
}
