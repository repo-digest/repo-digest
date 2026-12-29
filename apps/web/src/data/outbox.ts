// T016: persistence. The "outbox" is the device's copy of every PWA-owned file plus a dirty flag;
// sync merges it with the remote copy (LWW), so undo and edits behave the same before and after a flush.
import { get, set } from 'idb-keyval';
import type {
  AssessmentRun,
  AssessmentsFile,
  DigestDate,
  DigestFile,
  Iso,
  LessonOutcomesFile,
  LessonsFile,
  ProfileFile,
  RepoStatusFile,
  SavedFile,
  StarsFile,
  SwipesFile,
} from '@repo-digest/domain';

/** An assessment that this device started. */
export interface AssessmentRequest {
  runId: number;
  repos: number;
}

export interface PersistedState {
  token: string | null;
  profile: ProfileFile;
  swipes: SwipesFile;
  saved: SavedFile;
  /** FR-021n: what verifying the lessons showed. */
  lessonResults: LessonOutcomesFile;
  dirty: boolean;
  /** Latest fetched digest (FR-016). */
  digest: DigestFile | null;
  /** ETag of that digest, so a digest rebuilt the same day is fetched again (FR-005b). */
  digestEtag: string | null;
  /** FR-021b: the pipeline's star snapshots, for current stars and the daily trend of saved repos. */
  stars: StarsFile | null;
  /** ETag of that file, so it is only downloaded again after the pipeline rewrites it. */
  starsEtag: string | null;
  /** T042: archived / unavailable flags for saved repos, from the pipeline's meta/repo-status.json. */
  repoStatus: RepoStatusFile | null;
  repoStatusEtag: string | null;
  /** FR-021f: finished assessments, the one in progress, and the last that failed. */
  assessments: AssessmentsFile | null;
  assessmentsEtag: string | null;
  /** FR-021l: the lessons of all assessments. */
  lessons: LessonsFile | null;
  lessonsEtag: string | null;
  /** The project that the Lessons screen shows. Null means all of them. */
  lessonProject: string | null;
  assessing: AssessmentRequest | null;
  assessmentFailed: AssessmentRequest | null;
  /** From older app versions, which kept only a time: every run that finished up to then is handled. */
  assessmentHandledAt: Iso | null;
  /** The `runKey` of the runs that the user applied or discarded here. */
  assessmentsHandled: string[];
  /** The user's last choice. */
  assessmentRules: AssessmentRun['rules'];
  /** FR-005b: how many of that digest's extra cards this device has revealed. */
  revealedExtra: { date: DigestDate; count: number } | null;
  /** R2: at most one fallback dispatch per day per device. */
  lastDispatchDate: DigestDate | null;
}

const KEY = 'repo-digest/state/v1';

export async function loadPersisted(): Promise<PersistedState | undefined> {
  try {
    return await get<PersistedState>(KEY);
  } catch {
    return undefined; // private mode or storage blocked: start empty
  }
}

export async function savePersisted(state: PersistedState): Promise<void> {
  try {
    await set(KEY, state);
  } catch {
    // Storage blocked: the app still works for this session.
  }
}
