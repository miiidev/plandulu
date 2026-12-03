// PlanDulu service worker — exists ONLY to display push notifications
// (phase 2, feature F9; the owner approved lifting the phase-1 "no service
// worker" rule for reminders). There is no caching and no offline support:
// the PWA rules from phase 1 are otherwise unchanged.

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {};
  }
  const title = typeof payload.title === "string" ? payload.title : "Time to study";
  const body =
    typeof payload.body === "string" ? payload.body : "Your study session is starting.";
  const url = typeof payload.url === "string" ? payload.url : "/plan";
  const tag = typeof payload.tag === "string" ? payload.tag : undefined;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      tag,
      data: { url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/plan";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if (client.url.includes(url)) return client.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
