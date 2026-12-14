// T017: pull → merge (LWW) → one commit → refresh digest. Triggers: open, online, 5 s after a change, hidden.
import {
  addDays,
  emptyProfile,
  emptyRepoStatus,
  emptySaved,
  emptyStars,
  emptySwipes,
  mergeProfile,
  mergeSaved,
  mergeSwipes,
  parseFile,
  PATHS,
  sgDate,
  stableStringify,
  type DigestFile,
  type RepoStatusFile,
  type StarsFile,
} from '@repo-digest/domain';
import { maybeDispatchDigest } from './digest-fallback';
import {
  AccessError,
  DataRepoClient,
  RefMovedError,
  type FileWrite,
} from './github-client';
import { getState, nowIso, setState } from './store';

const DEBOUNCE_MS = 5_000;
const MAX_ATTEMPTS = 3;

let inFlight: Promise<void> | null = null;
let rerun = false;
let timer: ReturnType<typeof setTimeout> | undefined;

export function scheduleSync(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), DEBOUNCE_MS);
}

export function startSyncTriggers(): void {
  void syncNow();
  window.addEventListener('online', () => void syncNow());
  window.addEventListener('offline', () => setState({ syncStatus: 'offline' }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && getState().dirty)
      void syncNow(); // best effort
  });
}

export function syncNow(): Promise<void> {
  if (inFlight) {
    rerun = true;
    return inFlight;
  }
  inFlight = run().finally(() => {
    inFlight = null;
    if (rerun) {
      rerun = false;
      void syncNow();
    }
  });
  return inFlight;
}

async function run(): Promise<void> {
  const { token } = getState();
  if (!token) return;
  if (!navigator.onLine) {
    setState({ syncStatus: 'offline' });
    return;
  }
  setState({ syncStatus: 'syncing', syncError: null });
  const client = new DataRepoClient(token);
  try {
    await pushLocalChanges(client);
    await refreshDigest(client);
    await refreshStars(client);
    await refreshRepoStatus(client);
    await maybeDispatchDigest(client);
    setState({ syncStatus: 'idle', lastSyncedAt: nowIso() });
  } catch (error) {
    if (error instanceof AccessError) {
      // FR-030a: keep unsynced changes, send the user back to Setup.
      setState({
        token: null,
        accessExpired: true,
        syncStatus: 'error',
        syncError: error.message,
      });
      return;
    }
    setState({
      syncStatus: navigator.onLine ? 'error' : 'offline',
      syncError: error instanceof Error ? error.message : String(error),
    });
  }
}

async function pushLocalChanges(client: DataRepoClient): Promise<void> {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const start = getState();
    const [profileText, swipesText, savedText] = await Promise.all([
      client.readFile(PATHS.profile),
      client.readFile(PATHS.swipes),
      client.readFile(PATHS.saved),
    ]);
    const merged = {
      profile: mergeProfile(
        start.profile,
        parseFile(PATHS.profile, profileText, emptyProfile),
      ),
      swipes: mergeSwipes(
        start.swipes,
        parseFile(PATHS.swipes, swipesText, emptySwipes),
      ),
      saved: mergeSaved(
        start.saved,
        parseFile(PATHS.saved, savedText, emptySaved),
      ),
    };
    const writes: FileWrite[] = [];
    const queue = (
      path: string,
      remote: string | null,
      value: unknown,
      isEmpty: boolean,
    ) => {
      const content = stableStringify(value);
      if (content !== remote && !(remote === null && isEmpty))
        writes.push({ path, content });
    };
    queue(
      PATHS.profile,
      profileText,
      merged.profile,
      Object.keys(merged.profile.tags).length === 0,
    );
    queue(
      PATHS.swipes,
      swipesText,
      merged.swipes,
      Object.keys(merged.swipes.swipes).length === 0,
    );
    queue(
      PATHS.saved,
      savedText,
      merged.saved,
      Object.keys(merged.saved.saved).length === 0,
    );
    try {
      await client.commitFiles(
        writes,
        `sync: ${writes.map((w) => w.path).join(', ')}`,
      );
    } catch (error) {
      if (error instanceof RefMovedError && attempt < MAX_ATTEMPTS) continue; // re-read, re-merge, retry
      throw error;
    }
    // Fold in anything changed locally while we were syncing.
    const current = getState();
    const changedMeanwhile = current.localVersion !== start.localVersion;
    setState({
      profile: changedMeanwhile
        ? mergeProfile(current.profile, merged.profile)
        : merged.profile,
      swipes: changedMeanwhile
        ? mergeSwipes(current.swipes, merged.swipes)
        : merged.swipes,
      saved: changedMeanwhile
        ? mergeSaved(current.saved, merged.saved)
        : merged.saved,
      dirty: changedMeanwhile,
    });
    if (changedMeanwhile) rerun = true;
    return;
  }
}

/**
 * FR-016 / FR-018: keep the latest fetched digest; a newer one replaces (expires) the older.
 * Today's digest is re-checked on every sync, since it can be rebuilt during the day.
 */
async function refreshDigest(client: DataRepoClient): Promise<void> {
  const today = sgDate();
  const { digest: current, digestEtag } = getState();
  const candidates = current ? [today] : [today, addDays(today, -1)];
  for (const date of candidates) {
    const path = PATHS.digest(date);
    const found = await client.readFileIfChanged(
      path,
      current?.date === date ? (digestEtag ?? null) : null,
    );
    if (found === 'unchanged') return;
    if (found === null) continue;
    const digest: DigestFile = parseFile(path, found.text, () => ({
      version: 1,
      date,
      generatedAt: '',
      cards: [],
      failedSources: [],
    }));
    if (!current || digest.date >= current.date)
      setState({ digest, digestEtag: found.etag });
    return;
  }
}

/**
 * Pipeline-written files the PWA only reads. The pipeline rewrites them once a day, so a conditional
 * read is usually a free 304. A missing file clears the cached copy.
 */
async function refreshPipelineFile<T extends { version: number }>(
  client: DataRepoClient,
  path: string,
  empty: () => T,
  cached: { value: T | null; etag: string | null },
  store: (value: T | null, etag: string | null) => void,
): Promise<void> {
  const found = await client.readFileIfChanged(
    path,
    cached.value ? cached.etag : null,
  );
  if (found === 'unchanged') return;
  if (found === null) store(null, null);
  else store(parseFile(path, found.text, empty), found.etag);
}

/** FR-021b: current stars and the daily trend of saved repos. */
function refreshStars(client: DataRepoClient): Promise<void> {
  const { stars, starsEtag } = getState();
  return refreshPipelineFile<StarsFile>(
    client,
    PATHS.stars,
    emptyStars,
    { value: stars, etag: starsEtag },
    (value, etag) => setState({ stars: value, starsEtag: etag }),
  );
}

/** T042: archived / unavailable badges on saved repos. */
function refreshRepoStatus(client: DataRepoClient): Promise<void> {
  const { repoStatus, repoStatusEtag } = getState();
  return refreshPipelineFile<RepoStatusFile>(
    client,
    PATHS.repoStatus,
    emptyRepoStatus,
    { value: repoStatus, etag: repoStatusEtag },
    (value, etag) => setState({ repoStatus: value, repoStatusEtag: etag }),
  );
}
