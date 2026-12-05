// Service worker for ZhaoXi support chat alerts on the admin web (browser push from the backend,
// plus local alerts posted by the open page). Tapping opens or focuses the support desk on that chat.
const show = (alert) => self.registration.showNotification(alert.title || "💬 ZhaoXi Support", {
  body: alert.body || "",
  icon: "/icon.png",
  badge: "/icon.png",
  tag: alert.tag || `zhaoxi-support-${Date.now()}`,
  renotify: true,
  data: { url: alert.url || "/support-chat" },
});
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => {
  if (event.data?.type === "ZX_SUPPORT_ALERT") event.waitUntil(show(event.data.alert || {}));
});
self.addEventListener("push", (event) => {
  let alert = {};
  try { alert = event.data?.json() || {}; } catch {}
  event.waitUntil(show(alert));
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/support-chat";
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
    const desk = clients.find((client) => new URL(client.url).pathname === "/support-chat");
    if (desk && "navigate" in desk) return desk.navigate(url).then((client) => (client || desk).focus());
    return self.clients.openWindow(url);
  }));
});
