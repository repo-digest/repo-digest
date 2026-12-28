// The service worker: makes the app work offline, serves Mao's files, and brings in new versions.
// A new version takes over as soon as it has downloaded, but the open page still runs the old code until it
// reloads. An untouched page reloads by itself; otherwise the user decides, since they may be typing.
import { useSyncExternalStore } from 'react';

const READY_TIMEOUT_MS = 10_000;

let updateReady = false;
const listeners = new Set<() => void>();
let ready: Promise<boolean> = Promise.resolve(false);

/** Whether a service worker serves this page's requests. Waits for it on a first visit. */
export const serviceWorkerReady = (): Promise<boolean> => ready;

export function startUpdates(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;

  let touched = false;
  const touch = () => {
    touched = true;
  };
  for (const type of ['pointerdown', 'keydown', 'input'])
    window.addEventListener(type, touch, { once: true, capture: true });

  // The first worker of a page without one is not an update.
  let controller = sw.controller;
  sw.addEventListener('controllerchange', () => {
    const updated = controller !== null;
    controller = sw.controller;
    if (!updated) return;
    if (!touched) return location.reload();
    updateReady = true;
    for (const listener of listeners) listener();
  });

  ready = register(sw).catch((error: unknown) => {
    console.warn('Service worker not registered', error);
    return false;
  });
}

async function register(sw: ServiceWorkerContainer): Promise<boolean> {
  const registration = await sw.register(`${import.meta.env.BASE_URL}sw.js`, {
    scope: import.meta.env.BASE_URL,
  });
  // The browser looks for a new version when a page opens. An app left open looks when it is shown again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible')
      registration.update().catch(() => undefined); // offline: next time
  });
  if (sw.controller) return true;
  return new Promise((resolve) => {
    const done = () => resolve(sw.controller !== null);
    sw.addEventListener('controllerchange', done, { once: true });
    setTimeout(done, READY_TIMEOUT_MS);
    registration.active?.postMessage({ type: 'CLAIM' }); // after a hard refresh, see public/sw-claim.js
  });
}

export function useUpdateReady(): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => updateReady,
  );
}
