---
description: 'Task list for Personal Repo Discovery Digest'
---

# Tasks: Personal Repo Discovery Digest

**Input**: Design documents from `/specs/001-repo-discovery-digest/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: The only test tasks are fixture tests for the two HTML scrapers (T020, T021). The plan's risk table depends on them, and you approved them in the analysis fixes on 2026-12-13. Plan R18 describes broader testing if you want more.

**Organization**: Tasks are grouped by user story, so each story can be built and validated on its own.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: The user story the task belongs to (US1–US4)

## Path Conventions

- App repo (`<org>/repo-digest`, Nx): `apps/web/`, `apps/pipeline/`, `libs/domain/`
- Data repo (`<org>/repo-digest-data`): paths prefixed `data:`

---

## Phase 1: Setup

**Purpose**: Accounts, repos, workspace and CI

- [ ] T001 **(manual — you)** Create the free GitHub org, the public `repo-digest` repo (Pages source: Actions, Actions variable `VITE_DATA_REPO`) and the private `repo-digest-data` repo, per quickstart.md "One-time setup" steps 1, 2 and 4
- [x] T002 Initialise the Nx workspace with `apps/web` (React + Vite), `apps/pipeline` (Node) and `libs/domain` in `nx.json` and `package.json`
- [x] T003 [P] Configure strict TypeScript (`strict`, `noUncheckedIndexedAccess`, no implicit `any`) in `tsconfig.base.json`
- [x] T004 [P] Configure ESLint and Prettier, including `@typescript-eslint/no-explicit-any` and a raw-HTML ban as errors (`no-restricted-syntax` on `dangerouslySetInnerHTML`, since `eslint-plugin-react` doesn't support ESLint 10), in `eslint.config.mjs`
- [x] T005 [P] Add CI (`nx affected -t lint typecheck test`) in `.github/workflows/ci.yml`
- [x] T006 [P] Add the Pages deploy workflow, which passes `VITE_DATA_REPO` to the build, and set the Vite `base` path, in `.github/workflows/pages.yml` and `apps/web/vite.config.ts`
- [x] T007 [P] Add an esbuild `bundle` target that outputs a single `pipeline.mjs`, plus a release workflow on `pipeline-v*` tags, in `apps/pipeline/project.json` and `.github/workflows/release-pipeline.yml` (R1)

---

## Phase 2: Foundational

**Purpose**: Shared contracts, file I/O, sync and app shell. All stories depend on this phase.

**⚠️ CRITICAL**: No story work can start until this phase is complete.

- [x] T008 [P] Define the file contract types from contracts/data-repo-files.md in `libs/domain/src/files.ts`. Field types follow the data-model.md entity tables, and the field-level citations are in the implementing tasks below
- [x] T009 [P] Define the constants table from data-model.md "Constants" in `libs/domain/src/constants.ts`
- [x] T010 [P] Implement normalisation of tags, topics and dependency names, with scoped packages mapping to their scope (R9), in `libs/domain/src/normalise.ts`
- [x] T011 [P] Implement the per-field LWW merge for `Lww` fields, swipes (by data-model.md `Swipe.at`), briefs (by `ProjectBrief.updatedAt`) and tombstones (data-model.md `Swipe.action` `"none"`, `SavedRepo.removed`, `InterestTag.removed`, `ProjectBrief.deleted`) in `libs/domain/src/merge.ts`
- [x] T012 [P] Implement pipeline file I/O: read with version check, treat missing files as empty, write stable pretty JSON. In `apps/pipeline/src/data-files.ts`
- [x] T013 [P] Implement the pipeline GitHub client: GraphQL `repository(owner,name)` alias batching (~40), `nodes(ids)` (≤100) keyed by data-model.md `Repository.nodeId`, REST README, and REST rename fallback (R3, R8). In `apps/pipeline/src/github.ts`
- [x] T014 Implement the CLI entry (`digest` and `match` commands, `--data`, `--date`, `--dry-run`) in `apps/pipeline/src/main.ts` (depends on T012)
- [x] T015 [P] Implement the web GitHub client for the repo in `import.meta.env.VITE_DATA_REPO`: contents read, one-commit write through the Git Data API with retry ×3 when the ref moved, workflow dispatch, and 401/403 → `AccessError`. In `apps/web/src/data/github-client.ts`
- [x] T016 [P] Implement the IndexedDB store (token, file cache, outbox, last-dispatch date) with `idb-keyval` and `useSyncExternalStore` hooks in `apps/web/src/data/store.ts` and `apps/web/src/data/outbox.ts`
- [x] T017 Implement the sync engine (FR-017, FR-017a, FR-017b): it runs on open, on `online`, 5 s after the last change, and on `visibilitychange` to hidden. It pulls, merges (T011), commits once (T015), clears the outbox, and on `AccessError` keeps the outbox and routes to Setup (FR-030a). In `apps/web/src/data/sync.ts` (depends on T011, T015, T016)
- [x] T018 Build the app shell: router (Setup, Today, Saved, Briefs, Settings), `vite-plugin-pwa` precache, manifest, and the CSP `<meta>` from R14. In `apps/web/src/main.tsx`, `apps/web/index.html` and `apps/web/vite.config.ts`
- [x] T019 Build the Setup screen token step. Prerequisite: a token created per quickstart.md step 6. Show which repo the token must grant (`VITE_DATA_REPO`), validate it with `GET /repos/{VITE_DATA_REPO}`, store it, and show "Access expired" when routed from T017 (FR-030, FR-030a). In `apps/web/src/screens/Setup.tsx` (depends on T015, T016)

**Checkpoint**: The app installs, accepts a token, and round-trips a file through the data repo.

---

## Phase 3: User Story 1 - Daily swipe digest (Priority: P1) 🎯 MVP

**Goal**: Up to 10 cards each morning (9 tag-matched + 1 wildcard). Swipe to save or skip, undo, works offline, and saves can be seen in a simple list.

**Independent Test**: Set tags, run `digest.yml`, open the app, swipe through the cards, and see the saves listed (quickstart V1–V5, V14–V16, V18).

### Tests for User Story 1

- [x] T020 [P] [US1] (fixture is synthetic until replaced with a real capture in T052) Fixture test for the GitHub Trending parser against saved HTML, covering `owner/name` and the `stars-today` signal, plus a parse failure reported as a failed source. In `apps/pipeline/test/github-trending.spec.ts` with `apps/pipeline/test/fixtures/github-trending.html`
- [x] T021 [P] [US1] (fixture is synthetic until replaced with a real capture in T052) Fixture test for the Trendshift parser against saved HTML, covering `owner/name` and the `rank` signal, plus a parse failure reported as a failed source. In `apps/pipeline/test/trendshift.spec.ts` with `apps/pipeline/test/fixtures/trendshift.html`

### Pipeline

- [x] T022 [P] [US1] Implement the GitHub Trending source, returning `owner/name` and a `stars-today` signal (data-model.md `Sighting.signal`), in `apps/pipeline/src/sources/github-trending.ts` (R4)
- [x] T023 [P] [US1] Implement the Trendshift source, returning `owner/name` and a `rank` signal (data-model.md `Sighting.signal`), in `apps/pipeline/src/sources/trendshift.ts` (R5)
- [x] T024 [P] [US1] Implement the topic search source, one query per tag with data-model.md `InterestTag.base` value > 0, skipping tags where `InterestTag.removed.value = true`, in `apps/pipeline/src/sources/topic-search.ts` (R6)
- [x] T025 [P] [US1] Implement the Hacker News source per FR-002a, returning a `points` signal (data-model.md `Sighting.signal`), in `apps/pipeline/src/sources/hacker-news.ts` (R7)
- [x] T026 [P] [US1] Implement tag matching against data-model.md `Repository.topics`, `Repository.primaryLanguage` and `Repository.dependencies` (FR-012) in `libs/domain/src/match-tags.ts`
- [x] T027 [P] [US1] Implement `starGain()` returning data-model.md `StarGain` (`basisDays` 1–7 or `null`) per R10 in `libs/domain/src/star-gain.ts`
- [x] T028 [P] [US1] Implement the resurfacing rule `gain ≥ max(2 × gainAtSkip, 20)` using data-model.md `Swipe.gainAtSkip` (FR-007) in `libs/domain/src/resurface.ts`
- [x] T029 [P] [US1] Implement summary extraction for data-model.md `Card.summary` from `Repository.description` (nullable, so fall back to the first real README sentence, then "No description") (FR-010) in `libs/domain/src/summary.ts`
- [x] T030 [US1] Implement scoring, the top 9 relevant picks, and the wildcard by highest gain with ties broken by sources then stars. Set data-model.md `Card.isWildcard`. Skip tags where `InterestTag.removed.value = true`. Zero-weight tags add 0 and never veto (FR-004, FR-005, FR-005a, FR-024a). Tag weight here = `InterestTag.base.value`, which T046 replaces. In `libs/domain/src/score.ts` (depends on T026, T027)
- [x] T031 [US1] Implement snapshots: record repos seen today plus saved and skipped repos, and prune to the 8-calendar-day window (data-model.md `StarSnapshot`, R19, FR-008). In `apps/pipeline/src/snapshots.ts`
- [x] T032 [US1] Implement the digest orchestrator in `apps/pipeline/src/digest.ts` (depends on T013, T014, T022–T031):
  - collect (30 s timeout per source, failures to `failedSources`), with data-model.md `Sighting.source` per sighting
  - enrich, then merge by `Repository.id`
  - refresh saved and skipped repos with `nodes(ids)`, then snapshot
  - filter: FR-006 reads `saved.json`, FR-007 reads `swipes.json`. Briefs are never read, so FR-029 holds by design
  - score, then summaries, keeping `Card.sightings` (≥1) and `Card.matchedTags`
  - write exactly one `digests/<Digest.date>.json`, always, even if empty (`Digest.cards`, `Digest.failedSources`, FR-009, FR-009a)
- [ ] T033 [US1] **(manual — you; `nx run pipeline:bundle` verified)** Bundle the pipeline, tag `pipeline-v1`, and confirm the release has `pipeline.mjs` and the data repo variable `PIPELINE_REF=pipeline-v1` is set (quickstart.md step 3) (depends on T007, T032)
- [x] T034 [US1] Add `digest.yml` (written to `data-repo-template/.github/workflows/digest.yml`; copy it into the data repo): cron `37 20 * * *`, `workflow_dispatch` with `date`, download `pipeline.mjs` at `PIPELINE_REF`, run, then pull --rebase and push with retry ×3. Per contracts/workflows.md, in `data:.github/workflows/digest.yml` (depends on T033)

### Web

- [x] T035 [US1] Add the Setup tag step that writes data-model.md `InterestTag.base` (default weight) and `InterestTag.removed` to `profile.json` through the outbox, in `apps/web/src/screens/Setup.tsx`
- [x] T036 [P] [US1] Build the SwipeCard: summary, source badges, gain label per R10 (data-model.md `Card.gain`; source signal when `null`), matched tags, "Wildcard" label, GitHub link (FR-010–FR-013). In `apps/web/src/components/SwipeCard.tsx`
- [x] T037 [US1] Build the CardStack in `apps/web/src/components/CardStack.tsx`: Motion drag to save or skip.
  - A save writes a data-model.md `Swipe` (`action`, `matchedTags`, `Swipe.at`) and a `SavedRepo` (`origin: "digest"`, `SavedRepo.savedAt`).
  - A skip writes `Swipe.gainAtSkip` from `Card.gain`.
  - One-level undo writes `Swipe.action = "none"` and, for a save, `SavedRepo.removed = true` (FR-014, FR-015).
- [x] T038 [US1] Build the Today screen: load the latest fetched digest from cache, refresh when online, hide swiped cards, expire older digests once a newer one is fetched (FR-018), show a "Digest from <date>" label when it isn't today (FR-016), a failed-sources note (FR-009), and an empty state. In `apps/web/src/screens/Today.tsx`
- [x] T039 [US1] Implement the digest fallback (R2): after 07:30 SGT with no digest for today, no `queued` or `in_progress` run, and no dispatch yet today, dispatch `digest.yml` once. In `apps/web/src/data/digest-fallback.ts`
- [x] T040 [P] [US1] Build a read-only saved list (name, summary, GitHub link) of entries where data-model.md `SavedRepo.removed.value = false`, newest `SavedRepo.savedAt` first, in `apps/web/src/screens/Saved.tsx`

**Checkpoint**: The MVP is usable day to day. Validate with quickstart V1–V5, V14–V16 and V18.

---

## Phase 4: User Story 2 - Manage saved repositories (Priority: P2)

**Goal**: Notes, status and removal on the saved list, synced across devices.

**Independent Test**: Annotate, change status, filter, remove, then check on a second device (quickstart V6–V8).

- [x] T041 [P] [US2] Write contracts/data-repo-files.md `RepoStatusFile` (from data-model.md `Repository.isArchived`, and `unavailable` on 404) to `meta/repo-status.json` from the `nodes(ids)` refresh, in `apps/pipeline/src/repo-status.ts`, and call it from `apps/pipeline/src/digest.ts`. A saved repo whose node no longer resolves is `unavailable` and keeps its last archived flag. Takes effect once a new `pipeline-v*` release is tagged and `PIPELINE_REF` points at it
- [x] T040a [US2] Sort the saved list by stars with the daily trend from `snapshots/stars.json`, add the reviewed mark (data-model.md `SavedRepo.reviewed`), and the checkbox selection with JSON export (FR-021a, FR-021b, FR-021c). In `apps/web/src/screens/Saved.tsx`, `libs/domain/src/star-trend.ts` and `libs/domain/src/evaluation-export.ts` (depends on T040)
- [x] T042 [US2] Extend the Saved screen with a filter by data-model.md `SavedRepo.status` (FR-020, FR-021) and archived/unavailable badges overlaid from `meta/repo-status.json`, in `apps/web/src/screens/Saved.tsx` (depends on T040). The filter is a row of status chips with counts, kept in the URL (`?status=`). Sync reads `meta/repo-status.json` with a conditional request like `snapshots/stars.json`, and the archived flag it carries also feeds the JSON export
- [x] T043 [US2] Build the SavedItem editor for data-model.md `SavedRepo.note` and `SavedRepo.status` as LWW fields through the outbox (FR-019, FR-020, FR-022) in `apps/web/src/components/SavedItem.tsx`. Each row edits its status with a select and its note inline (Save, Cancel, Ctrl+Enter, Escape). Edits go through `editSaved()` in `libs/domain/src/saved-edit.ts`, which stamps only the fields whose value changes and stores notes trimmed
- [x] T043a [US2] Paste verdicts: parse the verdict table from an evaluation (name, verdict, reason), preview the matched and unrecognised names, then apply each verdict as a note verdict line, the reviewed mark, and status dropped for Skip (FR-021d). In `libs/domain/src/verdicts.ts` and `apps/web/src/components/PasteVerdicts.tsx` (depends on T043)
- [x] T043b [US2] Add a repo by URL (FR-021e): parse the link, look the repo up on GitHub, and save it as data-model.md `SavedRepo.origin = "manual"` with a save swipe that has no tags. In `libs/domain/src/saved-add.ts`, its Kotlin mirror `SavedAdd.kt`, and `apps/android/app/src/main/kotlin/app/repodigest/ui/AddRepo.kt` (depends on T043)
- [x] T043c [US2] Assess saved repos (FR-021f, FR-021h): `data-repo-template/.github/workflows/assess.yml` and `assess/`, the start panel, the progress line and the verdict preview in `apps/android/app/src/main/kotlin/app/repodigest/ui/Assessment.kt`, and which run waits in `apps/android/domain/src/main/kotlin/app/repodigest/domain/Assessment.kt` (depends on T043a)
- [x] T043d [US2] Share the JSON export and the verification prompt out, and a chat's reply in (FR-021g), in `MainActivity.kt` and `AppRoot.kt` (depends on T043c)
- [x] T043e [US2] Bring the web app back in `apps/web`, with T043b and T043c. The user copies the JSON export and the verification prompt there, because the share sheet (FR-021g) is only in the Android app
- [x] T043f [US2] Show how far an assessment is, and notify when it ends (FR-021i): the rule in `libs/domain/src/assessment-progress.ts` and `AssessmentProgress.kt`, `AssessmentWorker.kt` and `AssessmentNotifications.kt` in the Android app, and `notify.ts` with `sw-notify.js` in the web app (depends on T043c, T043e)
- [x] T043g [US2] Declutter the Saved screen (FR-021j, FR-021k): short cards that open, a local search, a bar for the selected repos, sheets for each task, and a link to each repo's part of the report. The rules are in `libs/domain/src/saved-view.ts` and `SavedView.kt`. The report headings come from `data-repo-template/assess/prompt.md`
- [x] T043h [US2] Lessons (FR-021l to FR-021n): `data-repo-template/assess/lessons.mjs`, the rules and the prompt in `libs/domain/src/lessons.ts` and `Lessons.kt`, and the Lessons screen in `apps/web/src/screens/Lessons.tsx` and `LessonsScreen.kt` (depends on T043g)
- [x] T043i [US2] Lesson results per project (FR-021o): the rules in `libs/domain/src/lessons.ts` and `Lessons.kt`, `ProjectSwitcher.tsx` in the web app and the switcher in `LessonsScreen.kt` (depends on T043h)
- [x] T044 [US2] Implement removal: set data-model.md `SavedRepo.removed` and write a skip `Swipe` with `gainAtSkip` from `starGain()` over `snapshots/stars.json` (FR-019a). In `apps/web/src/components/SavedItem.tsx` (depends on T043). The gain is taken as of the repo's latest snapshot, the skip keeps the save swipe's `matchedTags` (none for a brief save, FR-028), and the list offers one-step undo that restores the entry and the earlier swipe. Logic in `libs/domain/src/saved-remove.ts`

**Checkpoint**: US1 and US2 both work on their own.

---

## Phase 5: User Story 3 - Visible personalisation (Priority: P3)

**Goal**: Swipes tune tag weights, and the user can see, edit, reset, add and remove tags.

**Independent Test**: Save 3 `react` cards → weight 1.6. Reset → 1.0. Removals hold across devices (quickstart V9–V12).

- [ ] T045 [US3] Implement the derived weight per R11 from data-model.md `InterestTag.base` and digest `Swipe` entries after `base.setAt`, using the constants (`SAVE_DELTA`, `SKIP_DELTA`, `MIN_WEIGHT`, `MAX_WEIGHT`), in `libs/domain/src/weights.ts`
- [ ] T046 [US3] Switch scoring and topic search to the derived weight (replacing T030's base lookup), still skipping tags where data-model.md `InterestTag.removed.value = true`, in `libs/domain/src/score.ts` and `apps/pipeline/src/sources/topic-search.ts` (depends on T045)
- [ ] T047 [US3] Build the Settings screen: tags with their derived weights, edit (sets `InterestTag.base`), reset to `DEFAULT_WEIGHT`, add, and remove (sets data-model.md `InterestTag.removed`) (FR-023, FR-025). In `apps/web/src/screens/Settings.tsx` (depends on T045)

**Checkpoint**: US1–US3 work on their own.

---

## Phase 6: User Story 4 - Find repositories for a project (Priority: P4)

**Goal**: Saved briefs with on-demand matches, kept out of the digest.

**Independent Test**: Create a brief → Find matches → save one. Weights stay unchanged (quickstart V13).

- [ ] T048 [P] [US4] Implement `match`: GitHub search from data-model.md `ProjectBrief.keywords`, `ProjectBrief.language` and `ProjectBrief.minStars`, scored with the keywords as temporary tags at `DEFAULT_WEIGHT`. Write a `MatchResult` with `MatchResult.items` (0–10), `MatchResult.completedAt`, and `requestedAt` echoed (FR-027). In `apps/pipeline/src/match.ts`
- [ ] T049 [P] [US4] Add `match.yml` per contracts/workflows.md in `data:.github/workflows/match.yml`
- [ ] T050 [US4] Build the Briefs screen: create (new data-model.md `ProjectBrief.id` UUID), edit (bump `ProjectBrief.updatedAt`) and delete briefs, with `ProjectBrief.name`, `ProjectBrief.keywords`, `ProjectBrief.language`, `ProjectBrief.minStars` and `ProjectBrief.deleted` (FR-026). In `apps/web/src/screens/Briefs.tsx`
- [ ] T051 [US4] Build the BriefDetail screen: sync, dispatch `match.yml`, poll every 15 s until `MatchResult.requestedAt` matches, show "Still searching" meanwhile, and save a match as data-model.md `SavedRepo.origin = "brief"` with no swipe (FR-027, FR-028). In `apps/web/src/screens/BriefDetail.tsx` (depends on T050)

**Checkpoint**: All 4 stories work on their own.

---

## Phase 7: Polish & Cross-Cutting

- [ ] T052 Verify the GitHub Trending and Trendshift terms of service. Record the outcome in `specs/001-repo-discovery-digest/research.md` R4 and R5
- [ ] T053 Verify how GraphQL `repository(owner,name)` handles a renamed repo. Update R3 and `apps/pipeline/src/github.ts` if needed
- [ ] T054 [P] Add app icons and finish the install metadata in `apps/web/public/manifest.webmanifest`
- [ ] T055 Audit the CSP and rendering (no raw HTML anywhere, `connect-src` limited to `api.github.com`) in `apps/web/index.html`
- [ ] T056 Run quickstart.md validation scenarios V1–V18 and record the results in `specs/001-repo-discovery-digest/quickstart.md`

---

## Review follow-ups

- [ ] The Android app module trims a pasted token and a topic search with Kotlin's `trim()`, which keeps an invisible U+FEFF that the web app drops (`GitHubClient.kt`, `TagEditor.kt`, `SetupScreen.kt`). `jsTrim` does it right, but is internal to the domain module.
- [ ] The report link of a repo whose name holds paired underscores (`acme/__init__`) opens the top of the report, because Markdown reads them as bold (`repoReportPath`, `assess/prompt.md`).
- [ ] A server fault with no path, or with a deeper path, still marks a live saved repo `unavailable` (`github.ts`, `faults`).
- [ ] Of two incomplete runs on one day, keep the digest with more cards, extra cards included (`digest.ts`, `incomplete`).
- [ ] Set `timeout-minutes` in `digest.yml`, in the template and in the data repo.
- [ ] Test a full run in which only the `nodes(ids)` refresh of a saved repo fails.
- [ ] A pasted table row with spaces inside its emphasis (`** L1 **`) is dropped, and `**/*.ts,**/*.js` without a space or backticks loses characters (`markdown-table.ts`, `MarkdownTable.kt`).
- [ ] A refused read of `snapshots/stars.json` or `snapshots/repo-status.json` still stops the later sync steps in both apps (`refreshStars`, `refreshRepoStatus`). `refreshLessons` shows the fix.
- [ ] `RATE_LIMITED` beside partial data ends as a warning in the saved-repo refresh, not as a failed run.

## Dependencies & Execution Order

### Phases

- **Setup (1)** → **Foundational (2)** → stories → **Polish (7)**
- Foundational blocks every story.

### Stories

- **US1 (P1)**: Needs Foundational only. This is the MVP.
- **US2 (P2)**: Needs Foundational. T042 extends T040. T044 uses `starGain()` (T027). T041 hooks into `digest.ts` (T032).
- **US3 (P3)**: Needs Foundational. T046 changes T030.
- **US4 (P4)**: Needs Foundational. T048 reuses `score.ts` (T030).

Recommended order: US1 → US2 → US3 → US4.

### Within US1

- Pipeline: T020–T029 (parallel) → T030 → T031 → T032 → T033 → T034.
- Web, alongside: T035, then T036 → T037 → T038 → T039. T040 can be built any time.

## Parallel Example: User Story 1

```text
Task: "Fixture test GitHub Trending in apps/pipeline/test/github-trending.spec.ts"
Task: "Fixture test Trendshift in apps/pipeline/test/trendshift.spec.ts"
Task: "GitHub Trending source in apps/pipeline/src/sources/github-trending.ts"
Task: "Trendshift source in apps/pipeline/src/sources/trendshift.ts"
Task: "Topic search source in apps/pipeline/src/sources/topic-search.ts"
Task: "Hacker News source in apps/pipeline/src/sources/hacker-news.ts"
Task: "Tag matching in libs/domain/src/match-tags.ts"
Task: "starGain() in libs/domain/src/star-gain.ts"
Task: "Resurfacing rule in libs/domain/src/resurface.ts"
Task: "Summary extraction in libs/domain/src/summary.ts"
Task: "SwipeCard in apps/web/src/components/SwipeCard.tsx"
Task: "Read-only saved list in apps/web/src/screens/Saved.tsx"
```

## Implementation Strategy

### MVP first

1. Phase 1 + Phase 2 (T001–T019)
2. Phase 3 / US1 (T020–T040)
3. **Stop and validate** with quickstart V1–V5, V14–V16 and V18. Use it daily for a week.

### Then incremental

US2 (notes, status, removal) → US3 (visible learning) → US4 (briefs). Each one ships to Pages independently. Tag a new `pipeline-v*` only when pipeline code changes.

## Notes

- Constrained fields are cited as data-model.md `Entity.field`. The data model is the source of truth for their rules.
- Commit after each task or logical group.
- [ ] An assessment is offered again after a reinstall, or on another device, when the user reworded its verdict line in the note (`Assessment.kt`, `waitingRun`). The preview shows the verdict before it replaces anything.
- [ ] If a newer run judges the same repo while the older verdicts are open, the app still applies the older verdict (`Assessment.tsx`, `AppRoot.kt`). The app offers the newer verdict next, but a repo that the older one dropped stays dropped.
- [ ] When the web app is open in two tabs, the hidden one shows a notification although the user watches the assessment end in the other (`notify.ts`).
