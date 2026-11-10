/// <reference lib="webworker" />
// Custom service worker (injectManifest). Three jobs beyond precaching:
//   1. show a notification when a Web Push arrives (the care brain's reminders)
//   2. focus/open the app at the nudge's deep link when the notification is tapped
//   3. serve last-known API data when the network is down (offline honesty)
import { precacheAndRoute, type PrecacheEntry } from "workbox-precaching";
import { registerRoute } from "workbox-routing";
import { NetworkFirst } from "workbox-strategies";
import { ExpirationPlugin } from "workbox-expiration";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

// vite-plugin-pwa replaces self.__WB_MANIFEST with the built precache list.
precacheAndRoute(self.__WB_MANIFEST);

// GET /api/* → network first (4s timeout), falling back to the last good copy
// for up to an hour. A briefly-offline iPad shows yesterday's board instead of
// dead skeletons; the OfflineBanner labels it. Auth stays network-only.
registerRoute(
  ({ url, request }) =>
    request.method === "GET" && url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/auth/"),
  new NetworkFirst({
    cacheName: "api-cache",
    networkTimeoutSeconds: 4,
    plugins: [new ExpirationPlugin({ maxAgeSeconds: 60 * 60, maxEntries: 100 })],
  }),
);

interface PushPayload {
  title?: string;
  body?: string;
  url?: string;
  tag?: string;
}

self.addEventListener("push", (event: PushEvent) => {
  let data: PushPayload = {};
  try {
    data = event.data ? (event.data.json() as PushPayload) : {};
  } catch {
    data = { body: event.data?.text() };
  }
  const title = data.title || "Home Board";
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "",
      tag: data.tag,            // same-tag reminders collapse instead of stacking
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event: NotificationEvent) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      // Reuse an open tab if there is one — installed PWAs usually have a single window.
      for (const client of clients) {
        if ("focus" in client) {
          (client as WindowClient).navigate(url);
          return (client as WindowClient).focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});
