// receipts. service worker: shows notifications. no caching (always fresh site).
self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  e.waitUntil((async () => {
    let items = [];
    try { const r = await fetch("/api/notifs?pending=1", { credentials: "include", cache: "no-store" }); if (r.ok) items = (await r.json()).items || []; } catch {}
    if (!items.length) return self.registration.showNotification("receipts.", { body: "something moved on your job hunt. tap to see.", icon: "/icons/192.png", badge: "/icons/badge.png", tag: "receipts" });
    const show = items.length > 3 ? [{ id: "many", title: "🧾 " + items.length + " updates on your hunt", body: items.slice(0, 3).map(i => i.title.replace(/^\S+\s/, "")).join(" · "), url: "/" }] : items;
    for (const n of show) await self.registration.showNotification(n.title, { body: n.body, icon: "/icons/192.png", badge: "/icons/badge.png", tag: n.id, data: { url: n.url || "/" }, renotify: true });
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "/", self.location.origin).href;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) if (c.url.startsWith(self.location.origin)) { await c.focus(); c.navigate(url); return; }
    await self.clients.openWindow(url);
  })());
});
