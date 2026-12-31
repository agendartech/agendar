// Service worker das notificações (Web Push) do Agendar: mostra o aviso
// mesmo com a página fechada e abre a tela certa ao tocar.
self.addEventListener("install", () => self.skipWaiting())
self.addEventListener("activate", event =>
  event.waitUntil(self.clients.claim())
)

self.addEventListener("push", event => {
  let data = {}
  try {
    data = event.data ? event.data.json() : {}
  } catch {
    data = { title: "Agendar", body: event.data ? event.data.text() : "" }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Agendar", {
      body: data.body || "",
      icon: "/agendar-logo.png",
      badge: "/agendar-logo.png",
      tag: data.tag,
      data: { url: data.url || "/" },
    })
  )
})

self.addEventListener("notificationclick", event => {
  event.notification.close()
  const url = event.notification.data?.url || "/"
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then(list => {
        for (const client of list) {
          if (client.url === url && "focus" in client) {
            // Sem isto, a volta depois de muito tempo cairia no início.
            client.postMessage({ type: "agendar.notification-opened", url })
            return client.focus()
          }
        }
        return self.clients.openWindow(url)
      })
  )
})
