/* Postern service worker: installable PWA shell, offline/error fallback, web push notifications + app badge. */
const CACHE_NAME = "postern-offline-v1";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.add(new Request("/offline.html", { cache: "reload" })))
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
          const cached = await caches.match("/offline.html");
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

  event.respondWith(fetch(request));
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
    data: { url: data.url || "/" },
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
