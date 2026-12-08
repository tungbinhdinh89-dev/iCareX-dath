self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let payload = {}; try { payload = event.data?.json() ?? {}; } catch {}
    await self.registration.showNotification('iCareX - Nhắc bảo dưỡng', {
      body: 'Có kế hoạch bảo dưỡng cần chú ý. Mở iCareX để xem.',
      tag: typeof payload.tag === 'string' ? payload.tag : 'icarex-maintenance',
      data: { url: '/reminders' },
    });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL('/reminders', self.location.origin).href;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const existing = windows.find(client => new URL(client.url).origin === self.location.origin);
    if (existing) { await existing.navigate(url); await existing.focus(); }
    else await self.clients.openWindow(url);
  })());
});
