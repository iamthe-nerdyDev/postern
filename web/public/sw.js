/* Postern service worker: installable PWA shell, offline/error fallback, web push notifications + app badge. */
const CACHE_NAME = "postern-offline-v2";
const OFFLINE_URL = "/offline.html";
const OFFLINE_ASSETS = [
  OFFLINE_URL,
  "/fonts/bricolage-grotesque-latin-opsz-normal.woff2",
  "/fonts/dm-sans-latin-opsz-normal.woff2",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        cache.addAll(
          OFFLINE_ASSETS.map((url) => new Request(url, { cache: "reload" })),
        ),
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          return await fetch(request);
        } catch (error) {
          const cached = await caches.match(OFFLINE_URL);
          if (cached) return cached;
          return new Response(
            "<!doctype html><meta charset=\"utf-8\"><title>Postern</title><p>Can't reach the Postern server. Check your connection and try again.</p>",
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
          );
        }
      })()
    );
    return;
  }

  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/p/")) return;
  if (url.pathname === "/sw.js") return;

  if (url.pathname.startsWith("/fonts/")) {
    event.respondWith(
      caches.match(request).then((cached) => cached || fetch(request))
    );
    return;
  }

  event.respondWith(fetch(request));
});


function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const raw = atob(base64);
  const output = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        let key = event.oldSubscription?.options?.applicationServerKey;
        if (!key) {
          const response = await fetch("/api/config", { cache: "no-store" });
          if (!response.ok) return;
          const config = await response.json();
          if (!config.vapidPublicKey) return;
          key = urlBase64ToUint8Array(config.vapidPublicKey);
        }
        const subscription = await self.registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: key,
        });
        await fetch("/api/push/subscribe", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(subscription.toJSON()),
        });
      } catch {
        /* The app will prompt to re-enable notifications if this fails. */
      }
    })()
  );
});

function updateBadge(count) {
  try {
    if (count === 0) {
      if (self.navigator && self.navigator.clearAppBadge) {
        self.navigator.clearAppBadge().catch(() => {});
      }
    } else if (self.navigator && self.navigator.setAppBadge) {
      self.navigator.setAppBadge(count).catch(() => {});
    }
  } catch {
    /* Badging API not supported in this browser */
  }
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : "" };
  }
  const title = data.title || "Postern";
  const options = {
    body: data.body || "",
    tag: data.tag,
    renotify: Boolean(data.tag),
    data: { url: data.url || "/", mailbox: data.mailbox || "" },
    icon: "/icon-192.png",
    badge: "/badge-72.png",
  };
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(title, options);
      // If the app is open it reports the exact unread count; otherwise show 1.
      let setByClient = false;
      try {
        const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({ type: "postern:push-received", tag: data.tag || "" });
          setByClient = true;
        }
      } catch {
        /* ignore */
      }
      if (!setByClient) updateBadge(1);
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/";
  event.waitUntil(
    (async () => {
      updateBadge(0);
      const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && "focus" in client) {
          if ("navigate" in client) {
            try {
              await client.navigate(url);
            } catch {
              /* focus existing window if navigation is not allowed */
            }
          }
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })()
  );
});
