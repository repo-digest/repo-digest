// Data repo file contract (contracts/data-repo-files.md). Shared by the pipeline, the web app and, through libs/domain/fixtures, the Android app.
export type Iso = string; // ISO 8601 UTC, always produced by Date#toISOString
export type DigestDate = string; // YYYY-MM-DD, Asia/Singapore
export type RepoId = number; // GitHub databaseId

export type Source =
  'github-trending' | 'trendshift' | 'topic-search' | 'hacker-news';
export const SOURCES: readonly Source[] = [
  'github-trending',
  'trendshift',
  'topic-search',
  'hacker-news',
];

export type Status = 'to-try' | 'tried' | 'using' | 'dropped';
export const STATUSES: readonly Status[] = [
  'to-try',
  'tried',
  'using',
  'dropped',
];

export interface Lww<T> {
  value: T;
  updatedAt: Iso;
}

export interface Repository {
  id: RepoId;
  nodeId: string;
  nameWithOwner: string;
  description: string | null;
  primaryLanguage: string | null;
  topics: string[];
  dependencies: string[];
  isArchived: boolean;
  stars: number;
}

export type SignalKind = 'stars-today' | 'rank' | 'points' | 'tag';

export interface Sighting {
  source: Source;
  /** Display only. Never used for ranking (R10). */
  signal: { kind: SignalKind; value: number | string };
}

export type BasisDays = 1 | 2 | 3 | 4 | 5 | 6 | 7;
/** null = unknown: no snapshot 1–7 days old (R10). */
export type StarGain = { value: number; basisDays: BasisDays } | null;

export interface Card {
  repo: Repository;
  summary: string;
  sightings: Sighting[];
  gain: StarGain;
  matchedTags: string[];
  isWildcard: boolean;
  score: number;
}

export interface DigestFile {
  version: 1;
  date: DigestDate;
  generatedAt: Iso;
  cards: Card[];
  /** FR-005b: later batches, revealed on request. Same layout per batch as `cards`. Absent in older files. */
  extraCards?: Card[];
  failedSources: Source[];
}

export interface TagEntry {
  base: { value: number; setAt: Iso };
  removed: Lww<boolean>;
}

export interface ProfileFile {
  version: 1;
  tags: Record<string, TagEntry>;
}

export type SwipeAction = 'save' | 'skip' | 'none';

export interface SwipeEntry {
  action: SwipeAction;
  at: Iso;
  matchedTags: string[];
  gainAtSkip: number | null;
}

export interface SwipesFile {
  version: 1;
  swipes: Record<string, SwipeEntry>;
}

export interface SavedEntry {
  repo: Repository;
  savedAt: Iso;
  origin: 'digest' | 'brief' | 'manual';
  note: Lww<string>;
  status: Lww<Status>;
  removed: Lww<boolean>;
  /** FR-021a: the user has looked at it. Absent in older files, which means not reviewed. */
  reviewed?: Lww<boolean>;
}

export interface SavedFile {
  version: 1;
  saved: Record<string, SavedEntry>;
}

export interface BriefEntry {
  name: string;
  keywords: string[];
  language: string | null;
  minStars: number | null;
  updatedAt: Iso;
  deleted: boolean;
}

export interface BriefsFile {
  version: 1;
  briefs: Record<string, BriefEntry>;
}

export interface MatchResultFile {
  version: 1;
  briefId: string;
  requestedAt: Iso;
  completedAt: Iso;
  items: { repo: Repository; summary: string; matchedKeywords: string[] }[];
}

export interface StarsFile {
  version: 1;
  repos: Record<
    string,
    { nodeId: string; history: { date: DigestDate; stars: number }[] }
  >;
}

export interface RepoStatusFile {
  version: 1;
  repos: Record<string, { isArchived: boolean; unavailable: boolean }>;
}

/** assessments/runs.json: what assess.yml found, oldest run first, the latest 20 (FR-021f). */
export interface AssessmentsFile {
  version: 1;
  runs: {
    /** The GitHub Actions run id. The full report is assessments/<id>.md. */
    id: string;
    finishedAt: Iso;
    rules: 'work' | 'personal';
    /** The prompt that starts a verification of the Trial and Watch repos. Empty when there are none. */
    handoff: string;
    /** `commit` is the one that was read. */
    verdicts: {
      name: string;
      commit: string;
      verdict: 'Adopt' | 'Trial' | 'Watch' | 'Skip';
      reason: string;
    }[];
  }[];
}

/** How the source repo backs a lesson. It does not say that the lesson helps the user. */
export type Evidence = 'measured' | 'observed' | 'claimed';

export interface Lesson {
  /** "L" and a number. Never used again, because results and pasted tables name it. */
  id: string;
  /** One sentence that makes sense without the source repo. */
  text: string;
  /** Where the user could apply it. */
  use: string;
  effort: 'low' | 'medium' | 'high';
  /** Oldest first. A later assessment that finds the same lesson adds one. */
  sources: {
    /** The assessment, with its report at assessments/<runId>.md. */
    runId: string;
    repo: string;
    /** The one that was read. */
    commit: string;
    evidence: Evidence;
    /** The file, result or issue that shows it. */
    detail: string;
  }[];
}

/** assessments/lessons.json: the lessons of all assessments, oldest first (FR-021l). Only assess.yml writes it. */
export interface LessonsFile {
  version: 1;
  /** The number of the next new lesson. */
  nextId: number;
  lessons: Lesson[];
}

export type LessonResult = 'proven' | 'not-proven' | 'already' | 'rejected';

export interface LessonOutcome {
  result: LessonResult;
  /** One line. Empty when the user set the result by hand. */
  reason: string;
}

/**
 * state/lesson-results.json: what verifying each lesson showed, by lesson id and then by project (FR-021o). The project "*" is
 * a result that holds in every project. Null = cleared.
 */
export interface LessonOutcomesFile {
  version: 1;
  outcomes: Record<string, Record<string, Lww<LessonOutcome | null>>>;
  /** The projects that the user added, by name. False = removed. One with a result is in the list without this. */
  projects?: Record<string, Lww<boolean>>;
}

export const FILE_VERSION = 1 as const;

export const PATHS = {
  profile: 'profile.json',
  swipes: 'state/swipes.json',
  saved: 'state/saved.json',
  lessonOutcomes: 'state/lesson-results.json',
  briefs: 'briefs/briefs.json',
  stars: 'snapshots/stars.json',
  repoStatus: 'meta/repo-status.json',
  assessments: 'assessments/runs.json',
  lessons: 'assessments/lessons.json',
  report: (runId: string) => `assessments/${runId}.md`,
  digest: (date: DigestDate) => `digests/${date}.json`,
  matchResult: (briefId: string) => `briefs/results/${briefId}.json`,
} as const;

export const emptyProfile = (): ProfileFile => ({ version: 1, tags: {} });
export const emptySwipes = (): SwipesFile => ({ version: 1, swipes: {} });
export const emptySaved = (): SavedFile => ({ version: 1, saved: {} });
export const emptyBriefs = (): BriefsFile => ({ version: 1, briefs: {} });
export const emptyStars = (): StarsFile => ({ version: 1, repos: {} });
export const emptyAssessments = (): AssessmentsFile => ({
  version: 1,
  runs: [],
});
export const emptyLessons = (): LessonsFile => ({
  version: 1,
  nextId: 1,
  lessons: [],
});
export const emptyLessonOutcomes = (): LessonOutcomesFile => ({
  version: 1,
  outcomes: {},
});
export const emptyRepoStatus = (): RepoStatusFile => ({
  version: 1,
  repos: {},
});

export class UnsupportedVersionError extends Error {
  constructor(path: string, version: unknown) {
    super(
      `${path} has version ${String(version)}; this app reads version ${FILE_VERSION}. Update the app.`,
    );
    this.name = 'UnsupportedVersionError';
  }
}

/** Parse a data repo file. Missing → empty; newer version → throw so nothing is overwritten. */
export function parseFile<T extends { version: number }>(
  path: string,
  text: string | null,
  empty: () => T,
): T {
  if (text === null) return empty();
  const parsed = JSON.parse(text) as T; // trust boundary: our own files, version-checked below
  if (parsed.version !== FILE_VERSION)
    throw new UnsupportedVersionError(path, parsed.version);
  return parsed;
}

/** Pretty JSON with object keys sorted, so diffs stay readable. Array order is kept. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortKeys(value), null, 2) + '\n';
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}
