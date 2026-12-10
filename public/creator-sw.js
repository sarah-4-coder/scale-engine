// A push opens a fresh route even when the installed app is already suspended.
self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data?.json() ?? {}; } catch { /* Empty push */ }
  const creator = new URL(self.registration.scope).pathname === "/dashboard";
  event.waitUntil(self.registration.showNotification(payload.title || "Dotfluence", {
    body: "Open Dotfluence to view the update.",
    icon: "/creator-192.png",
    tag: payload.tag,
    data: { page: payload.page || (creator ? "/dashboard" : "/company/login") },
  }));
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL(event.notification.data?.page || "/dashboard", self.location.origin);
    if (url.origin !== self.location.origin) return;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const current = windows.find(client => new URL(client.url).origin === url.origin && new URL(client.url).pathname.startsWith("/dashboard") === url.pathname.startsWith("/dashboard"));
    url.searchParams.set("notice", Date.now().toString());
    if (current) {
      const navigated = await current.navigate(url.href).catch(() => null);
      if (navigated) return navigated.focus();
    }
    return self.clients.openWindow(url.href);
  })());
});
