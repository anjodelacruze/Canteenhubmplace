self.addEventListener("install", event => {
  self.skipWaiting();
});

self.addEventListener("activate", event => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", event => {
  let data = {};

  try {
    data = event.data.json();
  } catch {
    data = {
      title: "Canteen Hub POS",
      body: "May bagong online order!"
    };
  }

  const count = Number(data.count || 0);

  event.waitUntil((async () => {
    if ("setAppBadge" in self.navigator) {
      if (count > 0) {
        await self.navigator.setAppBadge(count);
      } else {
        await self.navigator.clearAppBadge();
      }
    }

    await self.registration.showNotification(
      data.title || "Canteen Hub POS",
      {
        body: data.body || "May bagong online order!",
        tag: "canteen-online-order",
        renotify: true,
        data: {
          url: "./pos.html"
        }
      }
    );
  })());
});

self.addEventListener("notificationclick", event => {
  event.notification.close();

  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({
      type: "window",
      includeUncontrolled: true
    });

    for (const client of clients) {
      if (client.url.includes("pos.html")) {
        return client.focus();
      }
    }

    return self.clients.openWindow("./pos.html");
  })());
});