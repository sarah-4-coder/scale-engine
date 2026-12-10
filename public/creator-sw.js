// Push only. Authenticated pages and API responses stay under normal browser caching.
self.addEventListener("push", event => {
  let tag;
  try { tag = event.data?.json().tag; } catch { /* Empty push */ }
  event.waitUntil(self.registration.showNotification(new URL(self.registration.scope).pathname === "/dashboard" ? "Dotfluence Creator" : "Dotfluence", {
    body: "You have a new update. Open your dashboard to see the details.",
    icon: "/creator-192.png", tag,
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(new URL(self.registration.scope).pathname === "/dashboard" ? "/dashboard" : "/company/login", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const dashboard = windows.find(client => client.url === url);
    if (dashboard) return dashboard.focus();
    return self.clients.openWindow(url);
  })());
});
