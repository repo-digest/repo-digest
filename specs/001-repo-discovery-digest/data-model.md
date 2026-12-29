# Data Model: Personal Repo Discovery Digest

**Feature**: `001-repo-discovery-digest` | **Date**: 2026-12-13 (revised after independent review)

All data lives as JSON files in the private data repo. File layouts are in [contracts/data-repo-files.md](./contracts/data-repo-files.md).
Times are ISO 8601 UTC. Digest dates are `YYYY-MM-DD` in Asia/Singapore.

## Constants

| Name                                   | Value                                          | Spec            |
| -------------------------------------- | ---------------------------------------------- | --------------- |
| `DEFAULT_WEIGHT`                       | 1.0                                            | FR-025          |
| `MIN_WEIGHT`                           | 0.1                                            | FR-024          |
| `MAX_WEIGHT`                           | 5.0                                            | R11             |
| `SAVE_DELTA` / `SKIP_DELTA`            | +0.2 / −0.1                                    | FR-024          |
| `RESURFACE_FACTOR` / `RESURFACE_FLOOR` | 2 / 20 stars                                   | FR-007          |
| `TAG_SLOTS` / `WILDCARD_SLOTS`         | 9 / 1                                          | FR-005, FR-005a |
| `BATCH_SIZE`                           | 10 (the digest, and each extra batch revealed) | FR-005b         |
| `SNAPSHOT_WINDOW_DAYS`                 | 8                                              | R19             |

## Entities

### Repository

Not stored on its own. It is embedded in cards, match results and saves.

| Field             | Type           | Rule                                                                         |
| ----------------- | -------------- | ---------------------------------------------------------------------------- |
| `id`              | number         | GitHub `databaseId`. The primary key everywhere (R3)                         |
| `nodeId`          | string         | GraphQL node ID, for `nodes(ids:)` refresh                                   |
| `nameWithOwner`   | string         | Display only. Refreshed whenever fetched                                     |
| `description`     | string \| null | GitHub "About" text                                                          |
| `primaryLanguage` | string \| null |                                                                              |
| `topics`          | string[]       |                                                                              |
| `dependencies`    | string[]       | Names from manifests at `HEAD` (R8). Empty for a repo added by URL (FR-021e) |
| `isArchived`      | boolean        |                                                                              |
| `stars`           | number         | At fetch time                                                                |

### StarSnapshot

| Field    | Type   | Rule        |
| -------- | ------ | ----------- |
| `repoId` | number |             |
| `date`   | string | Digest date |
| `stars`  | number |             |

- Taken daily for repos seen that day and for every saved or skipped repo (FR-008).
- Kept for the last 8 calendar days (R19).

### StarGain (derived, not stored)

`{ value: number; basisDays: 1..7 } | null`, computed by `starGain()` (R10). `null` means unknown and counts as 0 everywhere except display.

### Sighting

| Field    | Type                                                                              | Rule         |
| -------- | --------------------------------------------------------------------------------- | ------------ |
| `source` | `"github-trending" \| "trendshift" \| "topic-search" \| "hacker-news"`            |              |
| `signal` | `{ kind: "stars-today" \| "rank" \| "points" \| "tag"; value: number \| string }` | Display only |

### Digest

| Field           | Type     | Rule                                                                                                                                |
| --------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `date`          | string   | Exactly one digest per date, even if empty (FR-009a)                                                                                |
| `generatedAt`   | string   |                                                                                                                                     |
| `cards`         | Card[]   | 0–10 items. At most 1 has `isWildcard: true`                                                                                        |
| `extraCards`    | Card[]?  | FR-005b. Every remaining candidate, in batches, each laid out like `cards`. Revealed 10 at a time on request. Absent in older files |
| `failedSources` | Source[] | FR-009                                                                                                                              |

### Card

| Field         | Type       | Rule                                                             |
| ------------- | ---------- | ---------------------------------------------------------------- |
| `repo`        | Repository |                                                                  |
| `summary`     | string     | About text → first README sentence → `"No description"` (FR-010) |
| `sightings`   | Sighting[] | At least 1                                                       |
| `gain`        | StarGain   | FR-011                                                           |
| `matchedTags` | string[]   | FR-012                                                           |
| `isWildcard`  | boolean    | FR-005a                                                          |
| `score`       | number     | Kept for debugging and visible learning                          |

### InterestTag

Keyed by normalised name (R9).

| Field     | Type                                    | Rule                                                  |
| --------- | --------------------------------------- | ----------------------------------------------------- |
| `base`    | `{ value: number; setAt: string }`      | `value` in {0} ∪ [MIN, MAX]. Default `DEFAULT_WEIGHT` |
| `removed` | `{ value: boolean; updatedAt: string }` | LWW tombstone (FR-023)                                |

The effective weight is derived, never stored (R11). Re-adding resets `base` to the default.

### Swipe

One current swipe per repo. Swipes drive weights and skip rules only, never "is it saved?".

| Field         | Type                         | Rule                                                                     |
| ------------- | ---------------------------- | ------------------------------------------------------------------------ |
| `repoId`      | number                       | Key                                                                      |
| `action`      | `"save" \| "skip" \| "none"` | `"none"` = undo tombstone                                                |
| `at`          | string                       | The LWW timestamp (FR-017a)                                              |
| `matchedTags` | string[]                     | Copied from the card. Empty for a repo added by URL. Used by weight math |
| `gainAtSkip`  | number \| null               | `starGain().value ?? 0` when `action = "skip"`                           |

### SavedRepo

The single source of truth for "saved" (R13).

| Field      | Type                                     | Rule                                                                                                                   |
| ---------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `repo`     | Repository                               | Snapshot at save time                                                                                                  |
| `savedAt`  | string                                   |                                                                                                                        |
| `origin`   | `"digest" \| "brief" \| "manual"`        | A brief save writes no swipe (FR-028). A manual one, added by URL, writes a save swipe with no `matchedTags` (FR-021e) |
| `note`     | `{ value: string; updatedAt: string }`   | LWW per field                                                                                                          |
| `status`   | `{ value: Status; updatedAt: string }`   | LWW per field                                                                                                          |
| `removed`  | `{ value: boolean; updatedAt: string }`  | LWW tombstone. Removing also writes a skip swipe (FR-019a)                                                             |
| `reviewed` | `{ value: boolean; updatedAt: string }?` | LWW per field (FR-021a). Absent = not reviewed                                                                         |

`isArchived` and `unavailable` come from the pipeline's `meta/repo-status.json`, rebuilt daily from the `nodes(ids)` refresh. A saved repo whose node no longer resolves (deleted, made private) is `unavailable` and keeps its last known `isArchived`. One that GitHub gave no answer for keeps its last status. The PWA overlays both when showing saved repos, and the archived flag in the evaluation export (FR-021c) comes from there too.
Current stars and the daily trend (FR-021b) come from the pipeline's `snapshots/stars.json`, which already refreshes saved repos every day (FR-008).

**Status transitions**: `to-try` is the default. Any status can move to any other. No transition is blocked.

**Saved-repo lifecycle**:

```text
(none) ──save──► saved(removed=false) ──remove──► removed(removed=true) + skip swipe
                      ▲                                  │
                      └────────── save again ────────────┘
undo of a digest save: swipe → "none", saved.removed → true
undo of a remove:     saved.removed → false, swipe → the swipe it replaced (or "none"), re-stamped
```

### AssessmentRun

One finished assessment (FR-021f), in `assessments/runs.json`. Its shape is in [contracts/data-repo-files.md](./contracts/data-repo-files.md). Only `assess.yml` writes it.

A run waits until this device applies or discards it, and the app offers the newest waiting run first.
A run that the user repeats on GitHub keeps its id, and waits again with its new verdicts.
A verdict stops waiting when a later run judges the same repo.
A run also stops waiting when every note already holds its verdict, for example because another device applied it.
What a device applied or discarded is device-local, because the applied notes are what syncs.

### Lesson

One idea from the assessments (FR-021l), in `assessments/lessons.json`. Its shape is in [contracts/data-repo-files.md](./contracts/data-repo-files.md). Only `assess.yml` writes it.

Unlike the runs, lessons are never dropped for their age.
What a verification showed is in `state/lesson-results.json`, which only the apps write, by lesson id and then by project. It merges with LWW per lesson and project, and null clears it.
A project is its GitHub `owner/name`, or a folder name. The project `*` is a result that holds in every project (FR-021o).
The list of projects is every project that has a result, and every one that the user added (`projects` in the same file, LWW per name, false after a removal).
A result can stay without its lesson when the user repeats a run on GitHub and the lesson is gone. The apps ignore it.

### ProjectBrief

| Field       | Type           | Rule                 |
| ----------- | -------------- | -------------------- |
| `id`        | string         | UUID                 |
| `name`      | string         | 1–80 characters      |
| `keywords`  | string[]       | 1–10 items           |
| `language`  | string \| null | Optional filter      |
| `minStars`  | number \| null | Optional filter, ≥ 0 |
| `updatedAt` | string         | LWW per brief        |
| `deleted`   | boolean        | Tombstone for sync   |

### MatchResult

| Field         | Type                                                                 | Rule                                                  |
| ------------- | -------------------------------------------------------------------- | ----------------------------------------------------- |
| `briefId`     | string                                                               |                                                       |
| `requestedAt` | string                                                               | Echo of the dispatch input. The PWA's freshness check |
| `completedAt` | string                                                               |                                                       |
| `items`       | `{ repo: Repository; summary: string; matchedKeywords: string[] }[]` | 0–10                                                  |

## Which file each rule reads

| Rule                    | Reads                                                            |
| ----------------------- | ---------------------------------------------------------------- |
| FR-006 exclude saved    | `state/saved.json` (`removed.value = false`)                     |
| FR-007 exclude skipped  | `state/swipes.json` (`action = "skip"`) + `snapshots/stars.json` |
| FR-024 weights          | `profile.json` + `state/swipes.json`                             |
| FR-008 what to snapshot | today's candidates + `saved.json` + skips in `swipes.json`       |
| SC-002 saves per week   | `state/saved.json` (`savedAt`)                                   |

## Relationships

```text
Digest 1─* Card *─1 Repository
Card 1─* Sighting
Repository 1─* StarSnapshot
Repository 1─0..1 Swipe
Repository 1─0..1 SavedRepo
ProjectBrief 1─0..1 MatchResult (latest only)
InterestTag *─* Swipe (via matchedTags)
```
