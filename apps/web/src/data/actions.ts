// Local mutations. Each one marks the outbox dirty and schedules a sync (FR-017b).
import {
  addSaved,
  BATCH_SIZE,
  DEFAULT_WEIGHT,
  editSaved,
  gainAtRemoval,
  gainValue,
  isValidWildcard,
  isWildcard,
  normalise,
  removeSaved,
  restoreSaved,
  runKey,
  listLessonProject,
  setLessonOutcomes,
  sgDate,
  type AssessmentRun,
  type Card,
  type LessonEdit,
  type Repository,
  type SavedEdit,
  type SavedEntry,
  type SwipeEntry,
  type TagEntry,
} from '@repo-digest/domain';
import { getState, nowIso, setState } from './store';
import { scheduleSync } from './sync';

function commitLocal(patch: Parameters<typeof setState>[0]): void {
  setState({
    ...patch,
    dirty: true,
    localVersion: getState().localVersion + 1,
  });
  scheduleSync();
}

/** FR-023 (add part) / T035 */
export function addTags(names: readonly string[]): void {
  const now = nowIso();
  const tags: Record<string, TagEntry> = { ...getState().profile.tags };
  for (const raw of names) {
    const name = normalise(raw);
    if (!name || (isWildcard(name) && !isValidWildcard(name))) continue;
    const existing = tags[name];
    if (existing && !existing.removed.value) continue;
    tags[name] = {
      base: { value: DEFAULT_WEIGHT, setAt: now },
      removed: { value: false, updatedAt: now },
    };
  }
  commitLocal({ profile: { version: 1, tags } });
}

/** Removal is a tombstone (like undo), so it syncs and merges the same way. */
export function removeTag(name: string): void {
  const existing = getState().profile.tags[name];
  if (!existing || existing.removed.value) return;
  const tags = {
    ...getState().profile.tags,
    [name]: { ...existing, removed: { value: true, updatedAt: nowIso() } },
  };
  commitLocal({ profile: { version: 1, tags } });
}

export type SwipeChoice = 'save' | 'skip';

/** FR-014 / T037: a save writes a swipe and a saved entry; a skip records gainAtSkip. */
export function recordSwipe(card: Card, choice: SwipeChoice): void {
  const now = nowIso();
  const key = String(card.repo.id);
  const { swipes, saved } = getState();
  const nextSwipes = {
    ...swipes.swipes,
    [key]: {
      action: choice,
      at: now,
      matchedTags: card.matchedTags,
      gainAtSkip: choice === 'skip' ? gainValue(card.gain) : null,
    },
  };
  const nextSaved = { ...saved.saved };
  if (choice === 'save') {
    const existing = nextSaved[key];
    const entry: SavedEntry = existing
      ? { ...existing, removed: { value: false, updatedAt: now } }
      : {
          repo: card.repo,
          savedAt: now,
          origin: 'digest',
          note: { value: '', updatedAt: now },
          status: { value: 'to-try', updatedAt: now },
          removed: { value: false, updatedAt: now },
        };
    nextSaved[key] = entry;
  }
  commitLocal({
    swipes: { version: 1, swipes: nextSwipes },
    saved: { version: 1, saved: nextSaved },
  });
}

/** FR-015: undo writes a tombstone, so it works the same before and after a sync. */
export function undoSwipe(repoId: number, choice: SwipeChoice): void {
  const now = nowIso();
  const key = String(repoId);
  const { swipes, saved } = getState();
  const nextSaved = { ...saved.saved };
  const existing = nextSaved[key];
  if (choice === 'save' && existing)
    nextSaved[key] = { ...existing, removed: { value: true, updatedAt: now } };
  commitLocal({
    swipes: {
      version: 1,
      swipes: {
        ...swipes.swipes,
        [key]: { action: 'none', at: now, matchedTags: [], gainAtSkip: null },
      },
    },
    saved: { version: 1, saved: nextSaved },
  });
}

/** FR-019, FR-020, FR-021a: per-field LWW edits to saved repos, keyed by repo id. No-ops write nothing. */
export function editSavedRepos(
  edits: Readonly<Record<string, SavedEdit>>,
): void {
  const saved = editSaved(getState().saved, edits, nowIso());
  if (saved) commitLocal({ saved });
}

export function editSavedRepo(repoId: number, edit: SavedEdit): void {
  editSavedRepos({ [String(repoId)]: edit });
}

/** FR-021a: mark saved repos as reviewed (or not). LWW per repo, so it syncs like a note or status. */
export function setReviewed(repoIds: readonly number[], value: boolean): void {
  editSavedRepos(
    Object.fromEntries(repoIds.map((id) => [String(id), { reviewed: value }])),
  );
}

/** FR-005b: reveal the next batch of the current digest's extra cards. Device-local, so no sync. */
export function revealMoreCards(): void {
  const { digest, revealedExtra } = getState();
  if (!digest) return;
  const shown = revealedExtra?.date === digest.date ? revealedExtra.count : 0;
  const count = Math.min(shown + BATCH_SIZE, digest.extraCards?.length ?? 0);
  setState({ revealedExtra: { date: digest.date, count } });
}

/** T044 / FR-019a: remove a saved repo and record a skip. Returns the swipe it replaced, for undo. */
export function removeSavedRepo(
  repoId: number,
): { previous: SwipeEntry | null } | null {
  const { saved, swipes, stars } = getState();
  const entry = saved.saved[String(repoId)];
  if (!entry) return null;
  const gain = gainAtRemoval(stars, repoId, entry.repo.stars, sgDate());
  const removal = removeSaved({ saved, swipes }, repoId, gain, nowIso());
  if (!removal) return null;
  commitLocal({ saved: removal.saved, swipes: removal.swipes });
  return { previous: removal.previousSwipe };
}

export function undoRemoveSavedRepo(
  repoId: number,
  previous: SwipeEntry | null,
): void {
  const { saved, swipes } = getState();
  const restored = restoreSaved({ saved, swipes }, repoId, previous, nowIso());
  if (restored) commitLocal(restored);
}

/** FR-021e: save a repo the user looked up by URL. False when it is already in the list. */
export function addSavedRepo(repo: Repository): boolean {
  const { saved, swipes } = getState();
  const added = addSaved({ saved, swipes }, repo, nowIso());
  if (added) commitLocal(added);
  return added !== null;
}

/** FR-021f: the user applied or discarded this run. Device-local: the applied notes are what syncs. */
export function assessmentHandled(run: AssessmentRun): void {
  const { assessments, assessmentsHandled } = getState();
  // Only the runs that the file still lists, so this does not grow forever.
  const listed = new Set(assessments?.runs.map(runKey));
  setState({
    assessmentsHandled: [
      ...assessmentsHandled.filter((key) => listed.has(key)),
      runKey(run),
    ],
  });
}

/** FR-021n: set or clear (null) results of lessons, each in one project. No-ops write nothing. */
export function editLessonOutcomes(edits: readonly LessonEdit[]): void {
  const lessonResults = setLessonOutcomes(
    getState().lessonResults,
    edits,
    nowIso(),
  );
  if (lessonResults) commitLocal({ lessonResults });
}

export function setLessonProject(lessonProject: string | null): void {
  setState({ lessonProject });
}

/** FR-021o: add a project to the list and show it, or remove it and show all of them. */
export function editLessonProject(project: string, listed: boolean): void {
  setLessonProject(listed ? project : null);
  const lessonResults = listLessonProject(
    getState().lessonResults,
    project,
    listed,
    nowIso(),
  );
  if (lessonResults) commitLocal({ lessonResults });
}

export function setAssessmentRules(rules: AssessmentRun['rules']): void {
  setState({ assessmentRules: rules });
}

export function dismissAssessmentFailure(): void {
  setState({ assessmentFailed: null });
}
