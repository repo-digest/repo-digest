# Contract: Data Repo Files

The private data repo is the only interface between the pipeline and the PWA.
Types live in `libs/domain` and are the single source of truth for both sides.

## Layout and owners

Each file has exactly one writer (R13).

```text
repo-digest-data/                    writer
├── profile.json                     PWA
├── state/
│   ├── swipes.json                  PWA
│   ├── saved.json                   PWA
│   └── lesson-results.json          PWA
├── briefs/
│   ├── briefs.json                  PWA
│   └── results/<briefId>.json       pipeline
├── digests/<YYYY-MM-DD>.json        pipeline
├── snapshots/stars.json             pipeline
├── meta/repo-status.json            pipeline
├── assessments/
│   ├── runs.json                    assess.yml
│   ├── lessons.json                 assess.yml
│   └── <runId>.md                   assess.yml
├── assess/                          owner (copied from data-repo-template/)
└── .github/workflows/
    ├── assess.yml
    ├── digest.yml
    └── match.yml
```

## Types

```ts
// libs/domain/src/files.ts
export type Iso = string; // ISO 8601 UTC
export type DigestDate = string; // YYYY-MM-DD, Asia/Singapore
export type RepoId = number; // GitHub databaseId

export type Source =
  'github-trending' | 'trendshift' | 'topic-search' | 'hacker-news';
export type Status = 'to-try' | 'tried' | 'using' | 'dropped';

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

export interface Sighting {
  source: Source;
  signal: {
    kind: 'stars-today' | 'rank' | 'points' | 'tag';
    value: number | string;
  }; // display only
}

/** null = unknown (no snapshot 1–7 days old). See R10. */
export type StarGain = {
  value: number;
  basisDays: 1 | 2 | 3 | 4 | 5 | 6 | 7;
} | null;

export interface Card {
  repo: Repository;
  summary: string;
  sightings: Sighting[];
  gain: StarGain;
  matchedTags: string[];
  isWildcard: boolean;
  score: number;
}

/** digests/<date>.json — written every day, even when empty (FR-009a) */
export interface DigestFile {
  version: 1;
  date: DigestDate;
  generatedAt: Iso;
  cards: Card[]; // 0..10, at most one isWildcard
  extraCards?: Card[]; // FR-005b: every other candidate, later batches laid out like `cards`
  failedSources: Source[];
}

/** profile.json — tags keyed by normalised name */
export interface ProfileFile {
  version: 1;
  tags: Record<
    string,
    {
      base: { value: number; setAt: Iso };
      removed: Lww<boolean>;
    }
  >;
}

/** state/swipes.json — keyed by RepoId. Drives weights and skips only. */
export interface SwipesFile {
  version: 1;
  swipes: Record<
    string,
    {
      action: 'save' | 'skip' | 'none'; // 'none' = undo tombstone
      at: Iso;
      matchedTags: string[];
      gainAtSkip: number | null;
    }
  >;
}

/** state/saved.json — keyed by RepoId. The only answer to "is it saved?". */
export interface SavedFile {
  version: 1;
  saved: Record<
    string,
    {
      repo: Repository;
      savedAt: Iso;
      origin: 'digest' | 'brief' | 'manual'; // 'manual' = added by URL (FR-021e)
      note: Lww<string>;
      status: Lww<Status>;
      removed: Lww<boolean>;
      reviewed?: Lww<boolean>; // FR-021a. Absent in older files = not reviewed
    }
  >;
}

/** briefs/briefs.json */
export interface BriefsFile {
  version: 1;
  briefs: Record<
    string,
    {
      name: string;
      keywords: string[];
      language: string | null;
      minStars: number | null;
      updatedAt: Iso;
      deleted: boolean;
    }
  >;
}

/** briefs/results/<briefId>.json */
export interface MatchResultFile {
  version: 1;
  briefId: string;
  requestedAt: Iso;
  completedAt: Iso;
  items: { repo: Repository; summary: string; matchedKeywords: string[] }[];
}

/** snapshots/stars.json — dates within the last 8 calendar days (R19) */
export interface StarsFile {
  version: 1;
  repos: Record<
    string,
    { nodeId: string; history: { date: DigestDate; stars: number }[] }
  >;
}

/** meta/repo-status.json — keyed by RepoId, for saved repos */
export interface RepoStatusFile {
  version: 1;
  repos: Record<string, { isArchived: boolean; unavailable: boolean }>;
}

/** assessments/runs.json: what assess.yml found, oldest run first, the latest 20 (FR-021f). */
export interface AssessmentsFile {
  version: 1;
  runs: {
    /**
     * The GitHub Actions run id. The full report is assessments/<id>.md.
     * It has a `### owner/name` heading per repo, which the apps link to (FR-021k). Older reports have none.
     */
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
```

## Rules

- Every file has `version: 1`. A reader that sees a higher version shows "Update the app" and doesn't write.
- Writers produce pretty-printed JSON with stable key order, so diffs stay readable.
- Readers treat a missing file as empty (a fresh repo).
- Merge rule (PWA): for every `Lww` field, and for each swipe (by `at`) and brief (by `updatedAt`), keep the later timestamp. Fields resolve separately (FR-017a).
