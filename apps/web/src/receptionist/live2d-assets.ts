// Getting the Live2D files onto this device. They're licensed and can't ship in the public site, so they
// live in the private data repo under live2d/ (mirroring public/live2d/), and are fetched once with the
// user's token into the service worker's "live2d" cache, at the same /live2d/... URLs a local build
// serves them from. From then on the service worker's CacheFirst route serves them, offline too, and
// the loader in live2d.ts can't tell the difference.
import { DataRepoClient } from '../data/github-client';

const CACHE = 'live2d';
const BASE = `${import.meta.env.BASE_URL}live2d/`;
const MODEL_PATH = 'mao/mao_pro.model3.json';
const CORE_PATH = 'live2dcubismcore.min.js';
/** Written last, so a download interrupted halfway is retried rather than used. */
const COMPLETE_PATH = '.complete';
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

/**
 * True when the Live2D files can be loaded from /live2d/: already there, or now fetched from the
 * private data repo. False (the drawn receptionist stands in) when they can't be.
 */
export async function ensureLive2DAssets(
  token: string | null,
): Promise<boolean> {
  if (await servedHere()) return true;
  if (!token || !(await controller())) return false;
  try {
    const cache = await caches.open(CACHE);
    if (await cache.match(urlOf(COMPLETE_PATH))) return servedHere();
    const client = new DataRepoClient(token);
    const manifest = await client.readFile(`live2d/${MODEL_PATH}`);
    if (manifest === null) return false; // not uploaded: nothing to do
    const folder = MODEL_PATH.slice(0, MODEL_PATH.lastIndexOf('/') + 1);
    const queue = [
      CORE_PATH,
      ...modelFiles(JSON.parse(manifest)).map((f) => folder + f),
      MODEL_PATH,
    ];
    const workers = Array.from({ length: PARALLEL }, async () => {
      for (let path = queue.shift(); path; path = queue.shift())
        await download(client, cache, path);
    });
    await Promise.all(workers);
    await cache.put(urlOf(COMPLETE_PATH), new Response('ok'));
    return servedHere();
  } catch (error) {
    console.warn('Could not fetch the Live2D receptionist', error);
    return false;
  }
}
