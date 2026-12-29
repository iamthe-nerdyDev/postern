import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";
import { queryKeys } from "../lib/query";
import { useAuth } from "../context/AuthContext";

function cssColor(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawFavicon(count: number): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const dark = cssColor("--color-neutral-900", "black");
  const light = cssColor("--color-neutral-50", "white");
  const badge = cssColor("--color-rose-600", "crimson");

  ctx.fillStyle = dark;
  roundedRect(ctx, 0, 0, 64, 64, 15);
  ctx.fill();

  ctx.strokeStyle = light;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.beginPath();
  ctx.moveTo(32, 11);
  ctx.lineTo(53, 32);
  ctx.lineTo(32, 53);
  ctx.lineTo(11, 32);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(15, 29);
  ctx.lineTo(32, 40);
  ctx.lineTo(49, 29);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(27, 45);
  ctx.lineTo(27, 41);
  ctx.arc(32, 41, 5, Math.PI, 2 * Math.PI);
  ctx.lineTo(37, 45);
  ctx.stroke();

  ctx.fillStyle = badge;
  ctx.beginPath();
  ctx.arc(47, 47, 15, 0, 2 * Math.PI);
  ctx.fill();
  ctx.strokeStyle = dark;
  ctx.lineWidth = 3;
  ctx.stroke();

  const label = count > 99 ? "99+" : String(count);
  ctx.fillStyle = light;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fontSize = label.length === 1 ? 18 : label.length === 2 ? 15 : 12;
  ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
  ctx.fillText(label, 47, 48);

  return canvas.toDataURL("image/png");
}

function updateFavicon(count: number) {
  const link =
    document.querySelector<HTMLLinkElement>("#app-favicon") ??
    document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!link) return;

  if (count <= 0) {
    link.type = "image/svg+xml";
    link.href = "/favicon.svg";
    return;
  }

  const href = drawFavicon(count);
  if (!href) return;
  link.type = "image/png";
  link.href = href;
}

function updateAppBadge(count: number) {
  const nav = navigator as Navigator & {
    setAppBadge?: (value?: number) => Promise<void>;
    clearAppBadge?: () => Promise<void>;
  };
  if (count > 0 && typeof nav.setAppBadge === "function") {
    void Promise.resolve(nav.setAppBadge(count)).catch(() => {});
  } else if (typeof nav.clearAppBadge === "function") {
    void Promise.resolve(nav.clearAppBadge()).catch(() => {});
  }
}

export function UnreadSync() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { data: mailboxes } = useQuery({
    queryKey: queryKeys.mailboxes,
    queryFn: async () => (await api.mailboxes()).mailboxes,
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const unread = user
    ? (mailboxes ?? []).reduce((sum, mailbox) => sum + (mailbox.unreadCount ?? 0), 0)
    : 0;

  useEffect(() => {
    updateFavicon(unread);
    updateAppBadge(unread);
  }, [unread]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    function onMessage(event: MessageEvent) {
      if (event.data?.type === "postern:push-received") {
        void queryClient.invalidateQueries({ queryKey: ["threads"] });
        void queryClient.invalidateQueries({ queryKey: queryKeys.mailboxes });
      }
    }
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, [queryClient]);

  useEffect(
    () => () => {
      updateFavicon(0);
      updateAppBadge(0);
    },
    [],
  );

  return null;
}
