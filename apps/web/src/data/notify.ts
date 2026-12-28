// FR-021i: say that an assessment has ended while the user looks at something else. There is no push server, so
// this works only while the browser keeps the page.

/** Ask once, from a tap: browsers refuse the question otherwise. */
export function askToNotify(): void {
  if ('Notification' in window && Notification.permission === 'default')
    void Notification.requestPermission();
}

/** Nothing while the page is on screen: it shows the same there. */
export async function notifyWhenHidden(
  title: string,
  body: string,
): Promise<void> {
  if (document.visibilityState === 'visible') return;
  if (!('Notification' in window) || Notification.permission !== 'granted')
    return;
  // Android browsers show notifications only through the service worker, which also handles the tap.
  const registration = await navigator.serviceWorker?.getRegistration();
  await registration?.showNotification(title, {
    body,
    tag: 'assessment',
    data: { url: `${import.meta.env.BASE_URL}#/saved` },
  });
}
