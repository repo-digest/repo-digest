// T016: a tiny external store read with useSyncExternalStore. No state library (R17).
import { useSyncExternalStore } from 'react';
import {
  emptyLessonOutcomes,
  emptyProfile,
  emptySaved,
  emptySwipes,
  type AssessmentStage,
  type Iso,
} from '@repo-digest/domain';
import { loadPersisted, savePersisted, type PersistedState } from './outbox';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

export interface AppState extends PersistedState {
  loaded: boolean;
  accessExpired: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: Iso | null;
  /** FR-021i: how far the assessment in progress is. Null until GitHub was asked. */
  assessmentStage: AssessmentStage | null;
  /** Bumped on every local change, so sync can tell whether edits happened while it ran. */
  localVersion: number;
}

let state: AppState = {
  loaded: false,
  token: null,
  profile: emptyProfile(),
  swipes: emptySwipes(),
  saved: emptySaved(),
  lessonResults: emptyLessonOutcomes(),
  dirty: false,
  digest: null,
  digestEtag: null,
  stars: null,
  starsEtag: null,
  repoStatus: null,
  repoStatusEtag: null,
  assessments: null,
  assessmentsEtag: null,
  lessons: null,
  lessonsEtag: null,
  lessonProject: null,
  assessing: null,
  assessmentFailed: null,
  assessmentHandledAt: null,
  assessmentsHandled: [],
  assessmentRules: 'work',
  revealedExtra: null,
  lastDispatchDate: null,
  accessExpired: false,
  syncStatus: 'idle',
  syncError: null,
  lastSyncedAt: null,
  assessmentStage: null,
  localVersion: 0,
};

const listeners = new Set<() => void>();

export function getState(): AppState {
  return state;
}

export function setState(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
  void savePersisted({
    token: state.token,
    profile: state.profile,
    swipes: state.swipes,
    saved: state.saved,
    lessonResults: state.lessonResults,
    dirty: state.dirty,
    digest: state.digest,
    digestEtag: state.digestEtag,
    stars: state.stars,
    starsEtag: state.starsEtag,
    repoStatus: state.repoStatus,
    repoStatusEtag: state.repoStatusEtag,
    assessments: state.assessments,
    assessmentsEtag: state.assessmentsEtag,
    lessons: state.lessons,
    lessonsEtag: state.lessonsEtag,
    lessonProject: state.lessonProject,
    assessing: state.assessing,
    assessmentFailed: state.assessmentFailed,
    assessmentHandledAt: state.assessmentHandledAt,
    assessmentsHandled: state.assessmentsHandled,
    assessmentRules: state.assessmentRules,
    revealedExtra: state.revealedExtra,
    lastDispatchDate: state.lastDispatchDate,
  });
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAppState<T>(select: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

export async function hydrate(): Promise<void> {
  const persisted = await loadPersisted();
  setState({ ...(persisted ?? {}), loaded: true });
}

let lastIso = '';
/** Strictly increasing timestamps on this device, so two quick edits never tie (FR-017a). */
export function nowIso(): Iso {
  let iso = new Date().toISOString();
  if (iso <= lastIso) iso = new Date(Date.parse(lastIso) + 1).toISOString();
  lastIso = iso;
  return iso;
}
