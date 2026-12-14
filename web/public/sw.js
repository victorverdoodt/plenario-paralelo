// Service worker só para os avisos de quem segue parlamentares (web push). Não guarda o site em cache.
// A mensagem vem da rodada diária (scripts/enviar-notificacoes.ts): { titulo, corpo, url, tag }.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data ? e.data.json() : {}; } catch { m = { corpo: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(m.titulo || "Plenário Paralelo", {
    body: m.corpo || "Novidades dos parlamentares que você segue.",
    icon: "/favicon.svg",
    badge: "/favicon.svg",
    tag: m.tag || "seguindo",
    data: { url: m.url || "/?seguindo" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  // só abre páginas do próprio site
  const url = new URL(e.notification.data?.url || "/?seguindo", self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const abertas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of abertas) if (new URL(c.url).origin === url.origin && "navigate" in c) { await c.focus(); return c.navigate(url.href); }
    return self.clients.openWindow(url.href);
  })());
});
