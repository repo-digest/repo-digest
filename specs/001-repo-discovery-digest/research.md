# Research: Personal Repo Discovery Digest

**Feature**: `001-repo-discovery-digest` | **Date**: 2026-12-13 (revised after independent review)

Each entry: Decision, Rationale, Alternatives considered.
Facts checked on 2026-12-13. Re-check anything marked **Verify** during implementation.

---

## R1. Where the daily pipeline runs

- **Decision**: A scheduled GitHub Actions workflow in the **private data repo**. It downloads a single bundled `pipeline.mjs` from the public app repo's GitHub Release `PIPELINE_REF` (e.g. `pipeline-v1`), runs it with Node, and commits the results with the built-in `GITHUB_TOKEN`.
- **Bundling**: `nx run pipeline:bundle` (esbuild, one ESM file, dependencies inlined). A release workflow in the app repo attaches it to the tag.
- **Rationale**: No install and no workspace build on every run, so runs are shorter and have fewer points of failure. No stored secret for writing. $0: private repos on GitHub Free get 2,000 Actions minutes a month, and a run of about 1–2 minutes a day uses about 60.
- **Alternatives**: Checking out the app repo and building it daily installs React/Vite for nothing. Rejected. A pipeline in the public repo writing to the private repo needs a stored PAT. Rejected.

## R2. Schedule reliability (SC-004, FR-009a)

- **Decision**:
  - Cron `37 20 * * *` (UTC), which is 04:37 Singapore time, off the hour, with about 2.5 hours of buffer before 07:00. Plus `workflow_dispatch`.
  - The pipeline **always writes a digest**, an empty one with every source in `failedSources` when all of them fail.
  - PWA fallback: if today's digest is missing after 07:30, and no `digest` run is `queued` or `in_progress`, and the device hasn't already dispatched today (recorded in IndexedDB), dispatch `digest.yml` once.
- **Rationale**: GitHub documents that scheduled runs can be delayed under load or dropped. Always writing a digest means a total failure doesn't make the fallback fire on every app open.
- **Note**: The 60-day inactivity shutdown applies to public repos. The data repo is private and gets a commit every day.

## R3. Repository identity (FR-003, renames)

- **Decision**: Key every repository by GitHub's numeric `databaseId`. Also store the GraphQL node `id` (`nodeId`) for later lookups. `nameWithOwner` is display-only and refreshed whenever the repo is fetched.
- **Lookups**:
  - New sightings arrive as `owner/name` and are resolved with GraphQL `repository(owner:, name:)`.
  - Saved and skipped repos are refreshed daily with `nodes(ids: [...])` (up to 100 per call).
  - GraphQL has no lookup by `databaseId`, which is why `nodeId` is stored.
- **Verify**: Whether `repository(owner:, name:)` resolves a renamed repo's old name. If it returns null, retry once over REST `GET /repos/{owner}/{repo}`, which redirects on rename. If that also fails, drop the sighting.

## R4. Source: GitHub Trending

- **Decision**: Scrape `github.com/trending?since=daily` (all languages) with `node-html-parser`. Capture `owner/name` and "N stars today" as the display signal.
- **Risk**: The markup can change, so parsers are tested against saved HTML fixtures. A parse failure marks the source as failed (FR-009). **Verify** GitHub's terms on automated access before launch.

## R5. Source: Trendshift

- **Decision**: Scrape Trendshift's public daily trending page with `node-html-parser`. Capture `owner/name` and the rank.
- **Rationale**: Its robots.txt allows general crawling and disallows only the API, admin and auth paths. One request a day. The paid Signal API ($9/month) breaks the $0 rule.
- **Risk**: The markup is unknown until implementation. **Verify** the selectors and the terms of service, and save an HTML fixture on day one.

## R6. Source: GitHub topic search

- **Decision**: For each tag with a weight above zero, search `topic:<tag> created:>=<today−90d>`, sorted by stars, top 20.
- **Rationale**: The 90-day window surfaces rising new repos. The search API's limit of 30 requests a minute is ample for about 10 tags.

## R7. Source: Hacker News (FR-002a)

- **Decision**: Algolia HN API `search_by_date` with `query=github.com`, `restrictSearchableAttributes=url`, `tags=story`, and `numericFilters=points>=50,created_at_i>=<now−86400>`. Keep hits whose URL is `github.com/<owner>/<repo>`.
- **Rationale**: Official, free and keyless, with server-side point and date filters.

## R8. Pipeline order and enrichment

- **Decision**: collect (`owner/name` + signal) → **enrich** with GraphQL `repository(owner:, name:)`, about 40 aliases per query → **merge by `databaseId`** → refresh saved and skipped repos with `nodes(ids:)` → snapshot → rank → summaries.
- **Fields**: `databaseId`, `id`, `nameWithOwner`, `description`, `stargazerCount`, `primaryLanguage`, `repositoryTopics`, `isArchived`, and the text of `package.json`, `pyproject.toml`, `requirements.txt`, `go.mod` and `Cargo.toml` at `HEAD`.
- **READMEs**: fetched over REST only for selected cards with an empty description.
- **Budget**: about 150 candidates plus saved and skipped repos comes to about 10 GraphQL calls and about 10 REST calls. That's well under the `GITHUB_TOKEN` limit in Actions of 1,000 requests an hour per repo.

## R9. Tag matching without an LLM (FR-012)

- **Decision**: Normalise both sides to lowercase, with spaces and underscores turned into `-`. A tag matches when it equals:
  1. one of the repo's topics, or
  2. its primary language, or
  3. a dependency name, or the scope of a scoped package (`@nestjs/core` → `nestjs`).
- **Alternatives**: A per-tag alias list. Deferred until a real miss shows up.

## R10. Star gain and ranking (FR-004, FR-005, FR-005a, FR-007, FR-011)

**One function, used everywhere**: `starGain(repoId, today, snapshots)` returns `{ value: number; basisDays: 1..7 } | null`.

- Find the snapshot whose date is closest to `today − 7`, among dates in `[today − 7, today − 1]`.
- Then `value = round((starsToday − starsThen) × 7 / basisDays)`.
- With no snapshot in that range, it returns `null` (unknown).
- **Uses**: scoring, the wildcard and `gainAtSkip` all use `value ?? 0`. Source signals are never mixed in. They're display-only.

**Ranking**:

- `score = Σ weight(matchedTag) × (1 + log10(1 + max(0, gain))) × (1 + 0.25 × (sourceCount − 1))`
- Zero-weight tags add 0 and never veto (FR-024a).
- Relevant means at least one matched tag with weight > 0. Take the top 9 by `score`.
- Wildcard: the highest `gain` among the rest, ties broken by `sourceCount` and then `stars`. Tags are ignored.

**Card display** (FR-011): `basisDays = 7` → "+N stars / 7 d". `basisDays < 7` → "+N stars / 7 d (from N d)". `null` → the source signal.

## R11. Weights and tags (FR-023, FR-024, FR-024a, FR-025)

- **Decision**: The weight is **derived** each time it's read, never stored as a running total.
  - Tags are keyed by name. Each has `base: { value, setAt }` and `removed: { value, updatedAt }`.
  - Effective weight = `base.value`, then apply every digest swipe after `base.setAt` that matched the tag, in time order: save +0.2, skip −0.1, clamped to [0.1, 5.0] at each step.
  - A `base.value` of 0 stays 0, because swipes don't move it.
  - Re-adding a removed tag sets `removed.value = false` and `base = { 1.0, now }`.
- **Rationale**: The PWA and the pipeline compute the same value from the same files with one pure function. Tombstones stop a deleted tag from coming back after sync.

## R12. Skips that resurface (FR-007)

- **Decision**: Resurface when `gain ≥ max(2 × gainAtSkip, 20)`, using R10's `starGain(...).value ?? 0`.
- **Status**: Accepted on 2026-12-13 and added to spec FR-007.

## R13. Sync, conflicts and file ownership (FR-017, FR-017a, FR-017b, FR-019a)

**What triggers a sync (PWA)**:

- app open
- the `online` event
- 5 s after the last change (debounced)
- `visibilitychange` to hidden (best effort)

**Commit**: read the files → merge (latest timestamp wins per field) → write every changed file in **one commit** through the Git Data API. If the ref moved, re-read, re-merge and retry up to 3 times.

**Pipeline push**: `git pull --rebase` then `git push`, retried up to 3 times. The rebase never conflicts because the files don't overlap.

**One source of truth per fact**:

- "Saved?" is answered only by `saved.json` (`removed.value = false`).
- Swipes only feed weights and skip records.
- A digest save writes both a save swipe and a saved entry.
- A brief-match save writes only a saved entry, so weights don't change (FR-028).
- Adding a repo by URL writes a saved entry and a save swipe with no tags (FR-021e).
- Removing a saved repo sets `removed` and writes a skip swipe with `gainAtSkip` (FR-019a).
- Undo writes a swipe tombstone (`action: "none"`) and, for a save, sets `removed`. It works the same before and after a flush.

**Writers**: the PWA writes `profile.json`, `state/*` and `briefs/briefs.json`. The pipeline writes `digests/*`, `snapshots/*`, `briefs/results/*` and `meta/repo-status.json`.

## R14. Device access and hosting (FR-030, FR-030a, FR-031)

- **Token**: a fine-grained PAT limited to the data repo, with Contents read/write and Actions read/write, and an expiry. It's pasted once per device and stored in IndexedDB.
- **Origin**: The PWA is hosted from a **dedicated free GitHub organisation** (e.g. `<you>-digest`), so its Pages origin `<org>.github.io` serves nothing else. IndexedDB is per origin, so no other site can read the token.
- **CSP**: GitHub Pages can't set response headers, so the CSP is a `<meta http-equiv="Content-Security-Policy">` tag: `default-src 'self'; connect-src https://api.github.com; script-src 'self'; style-src 'self'`. No third-party scripts, no `dangerouslySetInnerHTML`, and README text rendered as plain text.
- **401/403 from GitHub**: keep the outbox, clear the token, and route to Setup with "Access expired — paste a new token".
- **Alternatives**: A project page on your personal `<you>.github.io` shares an origin with all your other Pages projects. Rejected. A custom domain costs money. Rejected. Cloudflare Pages is a valid free alternative. Kept as a backup.

## R15. Offline PWA (FR-016)

- **Decision**: `vite-plugin-pwa` (Workbox) precaches the app shell. The latest fetched digest, saves, profile and outbox live in IndexedDB through `idb-keyval`. Cards show "Digest from <date>" when the date isn't today.
- **Rationale**: iOS Safari has no Background Sync or periodic fetch, so the latest fetched digest is the honest offline promise.

## R16. Brief matching (FR-027, FR-028)

- **Decision**: The PWA saves the brief, syncs, and dispatches `match.yml` with `briefId` and `requestedAt`. The pipeline searches GitHub with the keywords and filters, ranks by `score` using the keywords as temporary tags of weight 1.0, and writes the top 10 to `briefs/results/<briefId>.json`. The PWA polls every 15 s and shows "Still searching" until `requestedAt` matches.
- **Risk**: Actions queue delays can exceed 5 minutes at peak times. The spec target is 8 of 10 requests within 5 minutes, not every request.

## R17. Libraries (UI)

- **Decision**: `react-router` for 5 screens. Motion's drag gesture for swiping. No global state library: hooks over an IndexedDB-backed store with `useSyncExternalStore`.

## R18. Testing

- **Decision**: Vitest everywhere: unit tests for `libs/domain` (gain, score, weights, merge, matching, summary, resurfacing), fixture-based parser tests for each source, and React Testing Library for key screens. No end-to-end suite in v1.

## R19. Snapshot retention (FR-008)

- **Decision**: Every run snapshots repos seen today plus every saved and skipped repo. Keep snapshots whose date is within the last 8 **calendar days**. Drop repos with no snapshot in that window, unless they are saved or skipped.
- **Rationale**: The gain is always measured against a real recent count, never a stale one. A repo that comes back after a gap gets an unknown gain until it has fresh history.

## R20. Assessing saved repos (FR-021f to FR-021h)

- **Decision**: A workflow in the private data repo runs Claude Code with the owner's subscription token. One job reads the untrusted repos and cannot write. A second job checks the result and commits it. The app starts the run and shows the verdicts before it applies them.
- **Rationale**: The manual way took nine steps across two apps. The data repo already has the saved list, free Actions minutes and a place for a private secret, so the app needs no new access and holds no Claude token.
- **Alternatives**: Calling Claude from the app puts a token on every device and stops when the app closes. Rejected. Sharing to the Claude app stays as the second way, for a discussion of the verdicts (FR-021g).
- **Risk**: A repo can try to steer its own verdict. Claude has no tool that writes, runs commands or opens pages there, and the user sees each verdict before it applies.

## R21. Verifying lessons (FR-021l to FR-021o)

- **Decision**: Each assessment returns its lessons as data and says which ones repeat a known lesson. The app builds the verification prompt itself, from fixed instructions and the picked lessons. The user runs it in Claude Code in one of their projects and pastes the results back.
- **Rationale**: Whether a lesson helps depends on the user's own setup, which the workflow cannot see. A prompt that the app builds needs no installed skill, and is the same in both apps through the shared fixtures.
- **Alternatives**: A check of the sources on GitHub needs no work from the user, but cannot say whether a lesson helps. Rejected. Reading the lesson tables of the reports was not reliable, because their columns differ from run to run.
- **Projects**: A lesson has one result per project, because each project has its own setup (FR-021o). One shared result was wrong as soon as the user verified in a second project. The session names the project, so the user can start without a list. A project that the user adds is stored, because one that was only chosen was lost when the user chose another. A result that depends only on `~/.claude` or on the source counts everywhere, so the user does not verify it again in each project.
- **File name**: The results are in `state/lesson-results.json`, not in the earlier `state/lessons.json`, which held one result per lesson and was never written to the data repo. An older app that is still installed cannot read the new shape, and a failed read stops its whole sync. With a new name, it does not see the file.
- **Risk**: The text of a lesson comes from an untrusted repo and reaches a session with full tools. The prompt says that lessons are data, and it asks before each trial and each change.
