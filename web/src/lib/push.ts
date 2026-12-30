
export interface BrowserPushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface BrowserPushState {
  supported: boolean;
  needsHomeScreen: boolean;
  permission: NotificationPermission;
  subscription: BrowserPushSubscription | null;
}

export class PushPermissionError extends Error {
  permission: NotificationPermission;
  constructor(message: string, permission: NotificationPermission) {
    super(message);
    this.name = "PushPermissionError";
    this.permission = permission;
  }
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

export function isStandaloneMode(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true
  );
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

function subscriptionToPayload(sub: PushSubscription): BrowserPushSubscription | null {
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return null;
  return {
    endpoint: json.endpoint,
    keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
  };
}

function applicationServerKeyMatches(
  sub: PushSubscription,
  vapidPublicKey: string,
): boolean {
  try {
    const existing: unknown = (
      sub.options as PushSubscriptionOptions | undefined
    )?.applicationServerKey;
    if (!existing) return true;
    let bytes: Uint8Array | null = null;
    if (existing instanceof ArrayBuffer) {
      bytes = new Uint8Array(existing);
    } else if (ArrayBuffer.isView(existing)) {
      bytes = new Uint8Array(
        existing.buffer,
        existing.byteOffset,
        existing.byteLength,
      );
    }
    if (!bytes) return true;
    const expected = urlBase64ToUint8Array(vapidPublicKey);
    if (bytes.length !== expected.length) return false;
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] !== expected[i]) return false;
    }
    return true;
  } catch {
    return true;
  }
}

async function fetchPushConfig(): Promise<{ vapidPublicKey?: string }> {
  const res = await fetch("/api/config", { cache: "no-store" });
  if (!res.ok) throw new Error("Could not load server configuration.");
  return res.json();
}

export async function getBrowserPushState(): Promise<BrowserPushState> {
  const supported = pushSupported();
  const needsHomeScreen = isIosDevice() && !isStandaloneMode();
  if (!supported) {
    return { supported: false, needsHomeScreen, permission: "default", subscription: null };
  }
  let subscription: BrowserPushSubscription | null = null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      let keyMatches = true;
      try {
        const config = await fetchPushConfig();
        if (config.vapidPublicKey) {
          keyMatches = applicationServerKeyMatches(sub, config.vapidPublicKey);
        }
      } catch {
        // If the server config is unreachable, keep the existing subscription.
      }
      // A subscription created with an older VAPID key cannot receive pushes
      // from this server. Treat it as unsubscribed so the user can re-enable.
      if (keyMatches) subscription = subscriptionToPayload(sub);
    }
  } catch {
    subscription = null;
  }
  return {
    supported: true,
    needsHomeScreen,
    permission: Notification.permission,
    subscription,
  };
}

export async function ensureBrowserSubscription(): Promise<BrowserPushSubscription> {
  if (!pushSupported()) {
    throw new Error("Push notifications are not supported in this browser.");
  }
  let permission: NotificationPermission = Notification.permission;
  if (permission === "default") {
    permission = await Notification.requestPermission();
  }
  if (permission !== "granted") {
    throw new PushPermissionError(
      permission === "denied"
        ? "Notifications are blocked for this site. Allow them in your browser settings and try again."
        : "Notification permission was not granted.",
      permission
    );
  }

  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const config = await fetchPushConfig();
  if (!config.vapidPublicKey) {
    throw new Error("Web Push is not configured on this server (missing VAPID key).");
  }
  let sub = await reg.pushManager.getSubscription();
  if (sub && !applicationServerKeyMatches(sub, config.vapidPublicKey)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(config.vapidPublicKey) as BufferSource,
    });
  }
  const payload = subscriptionToPayload(sub);
  if (!payload) throw new Error("Could not read the browser push subscription.");
  return payload;
}

export async function disableBrowserPush(): Promise<string | null> {
  if (!pushSupported()) return null;
  let endpoint: string | null = null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    endpoint = sub.endpoint;
    await sub.unsubscribe();
  }
  return endpoint;
}
