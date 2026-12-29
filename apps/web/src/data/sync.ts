// T017: pull → merge (LWW) → one commit → refresh digest. Triggers: open, online, 5 s after a change, hidden.
import {
  addDays,
  assessmentStage,
  emptyAssessments,
  emptyLessonOutcomes,
  emptyLessons,
  emptyProfile,
  emptyRepoStatus,
  emptySaved,
  emptyStars,
  emptySwipes,
  mergeLessonOutcomes,
  mergeProfile,
  mergeSaved,
  mergeSwipes,
  parseFile,
  PATHS,
  sgDate,
  stableStringify,
  type AssessmentRun,
  type AssessmentsFile,
  type DigestFile,
  type LessonsFile,
  type RepoStatusFile,
  type StarsFile,
} from '@repo-digest/domain';
import { plural } from '../plural';
import { maybeDispatchDigest } from './digest-fallback';
import {
  AccessError,
  DataRepoClient,
  GitHubError,
  RefMovedError,
  type FileWrite,
} from './github-client';
import { notifyWhenHidden } from './notify';
import type { AssessmentRequest } from './outbox';
import { getState, nowIso, setState } from './store';

const DEBOUNCE_MS = 5_000;
const MAX_ATTEMPTS = 3;
const ASSESS_WORKFLOW = 'assess.yml';
const ASSESSMENT_CHECK_MS = 10_000;

let inFlight: Promise<void> | null = null;
/** A look at the running assessment. A sync waits for it, so its older answer never lands on a newer one. */
let checking: Promise<void> | null = null;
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
  // While an assessment runs, follow it. Also in the background, where browsers slow this down, to notify.
  setInterval(() => void checkAssessment(), ASSESSMENT_CHECK_MS);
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
  await checking;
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
    await refreshAssessments(client);
    await refreshLessons(client);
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
    const [profileText, swipesText, savedText, outcomesText] =
      await Promise.all([
        client.readFile(PATHS.profile),
        client.readFile(PATHS.swipes),
        client.readFile(PATHS.saved),
        client.readFile(PATHS.lessonOutcomes),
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
      lessonResults: mergeLessonOutcomes(
        start.lessonResults,
        parseFile(PATHS.lessonOutcomes, outcomesText, emptyLessonOutcomes),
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
    queue(
      PATHS.lessonOutcomes,
      outcomesText,
      merged.lessonResults,
      Object.keys(merged.lessonResults.outcomes).length === 0 &&
        Object.keys(merged.lessonResults.projects ?? {}).length === 0,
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
      lessonResults: changedMeanwhile
        ? mergeLessonOutcomes(current.lessonResults, merged.lessonResults)
        : merged.lessonResults,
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

/** FR-021l: the lessons of all assessments. A refusal keeps the last known ones and never stops the sync. */
async function refreshLessons(client: DataRepoClient): Promise<void> {
  const { lessons, lessonsEtag } = getState();
  try {
    await refreshPipelineFile<LessonsFile>(
      client,
      PATHS.lessons,
      emptyLessons,
      { value: lessons, etag: lessonsEtag },
      (value, etag) => setState({ lessons: value, lessonsEtag: etag }),
    );
  } catch (error) {
    if (!(error instanceof GitHubError || error instanceof AccessError))
      throw error;
    console.warn('lessons not read', error);
  }
}

/** FR-021f: finished assessments, and whether the one this device started has ended. */
async function refreshAssessments(client: DataRepoClient): Promise<void> {
  // Asked first: a run that ended before the file was read has its verdicts in it.
  const request = getState().assessing;
  const ended = request !== null && (await hasEnded(client, request));
  if (request && !ended) await refreshStage(client, request);
  const { assessments, assessmentsEtag } = getState();
  await refreshPipelineFile<AssessmentsFile>(
    client,
    PATHS.assessments,
    emptyAssessments,
    { value: assessments, etag: assessmentsEtag },
    (value, etag) => setState({ assessments: value, assessmentsEtag: etag }),
  );
  const now = getState();
  const finished = (r: AssessmentRequest | null) =>
    r !== null &&
    !!now.assessments?.runs.some((run) => run.id === String(r.runId));
  // A failed run can still succeed when the user runs it again on GitHub.
  const failed = finished(now.assessmentFailed) ? null : now.assessmentFailed;
  if (finished(now.assessing)) {
    const run = now.assessments?.runs.find(
      (r) => r.id === String(now.assessing?.runId),
    );
    setState({ assessing: null, assessmentFailed: failed });
    await notify(
      `${plural(run?.verdicts.length ?? 0, 'verdict')} ready`,
      run?.verdicts.map((v) => `${v.name}: ${v.verdict}`).join('\n') ?? '',
    );
  } else if (ended && now.assessing === request) {
    setState({ assessing: null, assessmentFailed: request });
    await notify(
      'The assessment failed',
      'Nothing changed in your list. Tap to see more.',
    );
  } else if (failed !== now.assessmentFailed)
    setState({ assessmentFailed: failed });
}

/** A browser that refuses the notification must not stop the sync. */
const notify = (title: string, body: string) =>
  notifyWhenHidden(title, body).catch((error: unknown) =>
    console.warn('Notification not shown', error),
  );

/** Only for the progress bar, so a problem keeps the last known stage and never stops the sync. */
async function refreshStage(
  client: DataRepoClient,
  request: AssessmentRequest,
): Promise<void> {
  try {
    const stage = assessmentStage(await client.runJobs(request.runId));
    if (getState().assessing === request) setState({ assessmentStage: stage });
  } catch (error) {
    console.warn('Assessment progress not read', error);
  }
}

/** A deleted run has ended too. Any other refusal must not stop the sync: runs.json still tells of a success. */
async function hasEnded(
  client: DataRepoClient,
  request: AssessmentRequest,
): Promise<boolean> {
  try {
    return (await client.runConclusion(request.runId)) !== null;
  } catch (error) {
    if (error instanceof GitHubError) return error.status === 404;
    if (error instanceof AccessError) return false;
    throw error;
  }
}

/** Look only for the end of the assessment. A sync that is running already looks for it. */
async function checkAssessment(): Promise<void> {
  const { token, assessing } = getState();
  if (!token || !assessing || inFlight || checking || !navigator.onLine) return;
  const client = new DataRepoClient(token);
  checking = refreshAssessments(client)
    .then(() => refreshLessons(client))
    // The next look, or the next sync, tries again.
    .catch((error: unknown) => console.warn('Assessment check failed', error))
    .finally(() => {
      checking = null;
    });
  await checking;
}

let starting = false;

/**
 * FR-021f: assess these saved repos in the data repo. Syncs first, because the workflow reads the saved list
 * from there. Returns what went wrong, or null when the run started.
 */
export async function startAssessment(
  repos: readonly string[],
  rules: AssessmentRun['rules'],
): Promise<string | null> {
  if (starting) return 'An assessment is already starting.';
  starting = true;
  try {
    // A change during a sync starts another one, so wait until none is left.
    await syncNow();
    while (inFlight) await inFlight;
    const { token, assessing, dirty, syncStatus } = getState();
    if (assessing) return 'An assessment is already running.';
    if (!token) return 'GitHub refused the token.';
    if (dirty || syncStatus !== 'idle')
      return 'Your saved list could not sync, so nothing was started. Try again.';
    const runId = await new DataRepoClient(token).startWorkflow(
      ASSESS_WORKFLOW,
      { repos: repos.join(' '), rules },
    );
    if (runId === null)
      return 'The assessment started, but GitHub did not say as which run. Its verdicts show up here when it ends.';
    setState({
      assessing: { runId, repos: repos.length },
      assessmentStage: null,
      assessmentFailed: null,
    });
    return null;
  } catch (error) {
    console.warn('Assessment not started', error);
    if (error instanceof AccessError)
      return 'Your GitHub token may not start workflows. It needs Actions read and write.';
    if (error instanceof GitHubError)
      return error.status === 404
        ? `The data repo has no ${ASSESS_WORKFLOW} workflow yet.`
        : `GitHub said no (HTTP ${error.status}). Try again.`;
    return 'Could not reach GitHub. Check your connection.';
  } finally {
    starting = false;
  }
}
