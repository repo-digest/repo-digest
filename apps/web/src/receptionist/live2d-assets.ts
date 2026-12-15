// Getting the Live2D files onto this device. They're licensed and can't ship in the public site, so they
// live in the private data repo under live2d/ (mirroring public/live2d/), and are fetched once with the
// user's token into the service worker's "live2d" cache, at the same /live2d/... URLs a local build
// serves them from. From then on the service worker's CacheFirst route serves them, offline too, and
// the loader in live2d.ts can't tell the difference.
import { DataRepoClient } from '../data/github-client';

const CACHE = 'live2d';
/** Downloads land here first, and move into CACHE only once every file has arrived. */
const STAGING = 'live2d-download';
const BASE = `${import.meta.env.BASE_URL}live2d/`;
const MODEL_PATH = 'mao/mao_pro.model3.json';
const CORE_PATH = 'live2dcubismcore.min.js';
/** Parallel downloads: enough to be quick, few enough to be polite to the API. */
const PARALLEL = 4;

const CONTENT_TYPES: Record<string, string> = {
  js: 'text/javascript',
  json: 'application/json',
  png: 'image/png',
  moc3: 'application/octet-stream',
};

const urlOf = (path: string) => new URL(`${BASE}${path}`, location.href).href;

/** Whether the model is reachable at its /live2d/ URL: a local build, or already cached. */
async function servedHere(): Promise<boolean> {
  try {
    const res = await fetch(urlOf(MODEL_PATH));
    return res.ok && !!res.headers.get('content-type')?.includes('json');
  } catch {
    return false;
  }
}

/** The service worker controlling this page, waiting briefly on a first visit while it takes over. */
async function controller(): Promise<ServiceWorker | null> {
  if (!('serviceWorker' in navigator) || !('caches' in window)) return null;
  if (navigator.serviceWorker.controller)
    return navigator.serviceWorker.controller;
  const registered = await navigator.serviceWorker.getRegistration();
  if (!registered) return null;
  return new Promise((resolve) => {
    const done = () => resolve(navigator.serviceWorker.controller);
    navigator.serviceWorker.addEventListener('controllerchange', done, {
      once: true,
    });
    setTimeout(done, 5000);
  });
}

/** Every file the model needs, read from its model3.json (paths relative to the model's folder). */
function modelFiles(model: {
  FileReferences: {
    Moc: string;
    Textures: string[];
    Physics?: string;
    Pose?: string;
    DisplayInfo?: string;
    Expressions?: { File: string }[];
    Motions?: Record<string, { File: string }[]>;
  };
}): string[] {
  const refs = model.FileReferences;
  return [
    refs.Moc,
    ...refs.Textures,
    refs.Physics,
    refs.Pose,
    refs.DisplayInfo,
    ...(refs.Expressions ?? []).map((e) => e.File),
    ...Object.values(refs.Motions ?? {}).flatMap((group) =>
      group.map((m) => m.File),
    ),
  ].filter((f): f is string => !!f);
}

async function download(
  client: DataRepoClient,
  cache: Cache,
  path: string,
): Promise<void> {
  const blob = await client.readFileBytes(`live2d/${path}`);
  if (!blob) throw new Error(`live2d/${path} is missing from the data repo`);
  const ext = path.split('.').pop() ?? '';
  await cache.put(
    urlOf(path),
    new Response(blob, {
      headers: {
        'content-type': CONTENT_TYPES[ext] ?? 'application/octet-stream',
      },
    }),
  );
}

type Progress = (done: number, total: number) => void;

/**
 * Makes the Live2D files loadable from /live2d/: already there, or now fetched from the private data
 * repo. Returns null when they are, else why not (in words for the user; the drawn receptionist
 * stands in meanwhile).
 */
export async function ensureLive2DAssets(
  token: string | null,
  onProgress: Progress,
): Promise<string | null> {
  if (await servedHere()) return null;
  if (!token) return 'Waiting for your token.';
  if (!(await controller()))
    return "This browser isn't letting the app keep files offline yet. Reload the app and try again.";
  try {
    // A half-finished download must never look like a finished one (the model file being there is
    // what says she's ready), so files are staged and only move over once they've all arrived.
    await caches.delete(STAGING);
    const staging = await caches.open(STAGING);
    const client = new DataRepoClient(token);
    const manifest = await client.readFile(`live2d/${MODEL_PATH}`);
    if (manifest === null)
      return `Her files aren't in the data repo (live2d/${MODEL_PATH}).`;
    const folder = MODEL_PATH.slice(0, MODEL_PATH.lastIndexOf('/') + 1);
    const queue = [
      CORE_PATH,
      ...modelFiles(JSON.parse(manifest)).map((f) => folder + f),
      MODEL_PATH,
    ];
    const total = queue.length;
    let done = 0;
    onProgress(done, total);
    const workers = Array.from({ length: PARALLEL }, async () => {
      for (let path = queue.shift(); path; path = queue.shift()) {
        try {
          await download(client, staging, path);
        } catch (error) {
          queue.length = 0; // the others stop after their current file
          throw error;
        }
        onProgress(++done, total);
      }
    });
    // Wait for every download to stop before reporting, so none reports progress after a failure.
    const failed = (await Promise.allSettled(workers)).find(
      (r) => r.status === 'rejected',
    );
    if (failed) throw failed.reason;
    const cache = await caches.open(CACHE);
    const keys = await staging.keys();
    const isModel = (r: Request) => r.url === urlOf(MODEL_PATH);
    for (const request of [
      ...keys.filter((r) => !isModel(r)),
      ...keys.filter(isModel),
    ]) {
      const response = await staging.match(request);
      if (response) await cache.put(request, response);
    }
    await caches.delete(STAGING);
    return (await servedHere())
      ? null
      : "Her files downloaded, but the app can't read them back.";
  } catch (error) {
    console.warn('Could not fetch the Live2D receptionist', error);
    return `The download failed: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Forget the downloaded files, so the next attempt fetches them afresh. */
export async function clearLive2DAssets(): Promise<void> {
  if (!('caches' in window)) return;
  await caches.delete(CACHE);
  await caches.delete(STAGING);
}
