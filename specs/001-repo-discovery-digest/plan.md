# Implementation Plan: Personal Repo Discovery Digest

> **Platforms:** a native Android app in `apps/android` replaced the web app on 2026-12-16.
> The web app in `apps/web` returned on 2026-12-28, and the user can use either one.
> Where this document says PWA, web app or browser, read both apps.

**Branch**: `001-repo-discovery-digest` | **Date**: 2026-12-13 (revised after independent review) | **Spec**: [spec.md](./spec.md)

## Summary

A single-user PWA shows up to 10 GitHub repos a day as swipe cards: 9 tag-matched plus 1 wildcard.
A daily GitHub Actions job in a private data repo runs a bundled pipeline. The pipeline collects candidates from 4 sources, ranks them with rule-based tag weights and one star-gain function, and commits a digest JSON file every day.
The PWA is hosted on its own origin. It reads and writes the data repo directly with a fine-grained token, works offline from the latest fetched digest, and syncs changes within seconds.
There is no server and no database, and the digest uses no LLM. Running cost is $0.
The optional assessment of saved repos (FR-021f, R20) runs Claude on the user's own subscription.

## Technical Context

**Language/Version**: TypeScript 5.x, strict (`noImplicitAny`, `strictNullChecks`, `noUncheckedIndexedAccess`). Node 24 LTS for the pipeline.

**Primary Dependencies**:

- Web: React, Vite, `vite-plugin-pwa`, `react-router`, Motion (swipe drag), `idb-keyval`
- Pipeline: `node-html-parser`, native `fetch`, esbuild (bundle)
- Workspace: Nx

**Configuration**: The data repo is set at build time with `VITE_DATA_REPO=<org>/repo-digest-data`, an Actions variable in the app repo that `pages.yml` passes to the build.

**Storage**: JSON files in a private GitHub repo ([contracts/data-repo-files.md](./contracts/data-repo-files.md)). IndexedDB on the device for cache, outbox and token.

**Testing**: Vitest (unit, fixture-based parser tests). React Testing Library for screens.

**Target Platform**: Installable PWA on mobile Safari/Chrome and desktop Chrome, served from `<org>.github.io`. Pipeline on `ubuntu-latest` GitHub-hosted runners.

**Project Type**: Web app (static PWA) plus a scheduled CLI job.

**Performance Goals**: Digest run under 3 min. App ready to swipe within 2 s of opening from cache. Changes synced within 1 min while online (FR-017b).

**Constraints**: $0/month. Offline-capable. Single writer per data file. Token readable only by the PWA's own origin.

**Scale/Scope**: 1 user, ~150 candidates/day plus saved and skipped repos, 5 screens, ~10 tags, data repo growth < 10 MB/year.

## Constitution Check

No `memory/constitution.md` exists. Gates taken from your stated principles:

| Gate                                    | Status | Evidence                                                                                                                                   |
| --------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| KISS: simplest thing that works         | ✅     | No server, no DB, no LLM in the digest, no state library. 2 apps + 1 lib. Pipeline shipped as one bundled file                             |
| No speculative abstraction              | ✅     | One shared lib, used by both apps. No alias tables or plugin system for sources                                                            |
| SOLID: single responsibility            | ✅     | One writer per file. One source of truth per fact (`saved.json` for saves). One pure function per rule (gain, score, weight, match, merge) |
| Strict TS: no `any`, no unexplained `!` | ✅     | Shared typed file contracts. Parsers return `Result` types                                                                                 |
| $0 constraint (FR-032)                  | ✅     | Actions ~60 min/2,000. Pages free. Free GitHub org for hosting                                                                             |

**Post-design re-check**: ✅ Passes. Complexity Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-repo-discovery-digest/
├── spec.md
├── plan.md              # this file
├── research.md          # R1–R19 decisions
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── data-repo-files.md
│   └── workflows.md
└── tasks.md             # /speckit.tasks — not created yet
```

### Source Code

Two repos, both owned by a dedicated free GitHub org such as `<you>-digest`, so the PWA's origin is not shared (R14).

**1. `<org>/repo-digest`**: public Nx workspace. Pages hosts the PWA. Releases host `pipeline.mjs`.

```text
apps/
├── android/                     # Kotlin, Jetpack Compose: `domain` mirrors libs/domain, `app` is the UI
├── web/                         # React + Vite PWA
│   └── src/
│       ├── screens/             # Setup, Today, Saved, Briefs, Settings
│       ├── components/          # SwipeCard, CardStack, TagWeightRow…
│       ├── data/                # github-client.ts, sync.ts, outbox.ts, store.ts
│       └── main.tsx             # CSP set by <meta> in index.html
└── pipeline/                    # Node CLI: `digest` and `match`
    ├── src/
    │   ├── sources/             # github-trending.ts, trendshift.ts, topic-search.ts, hacker-news.ts
    │   ├── github.ts            # GraphQL repository()/nodes(), REST readme fallback
    │   ├── digest.ts            # collect → enrich → merge → refresh → snapshot → rank → write
    │   ├── match.ts
    │   └── main.ts
    └── test/fixtures/           # saved HTML/JSON per source
libs/
└── domain/                      # pure, framework-free, shared by both apps
    └── src/
        ├── files.ts             # data repo file types (contract)
        ├── constants.ts         # weights, slots, resurface factor/floor
        ├── normalise.ts         # tag/topic/dependency normalisation (R9)
        ├── match-tags.ts        # FR-012
        ├── star-gain.ts         # the one gain function (R10)
        ├── weights.ts           # derived weight (R11)
        ├── score.ts             # ranking + wildcard (R10)
        ├── verdicts.ts          # FR-021d
        ├── saved-add.ts         # FR-021e
        ├── assessment.ts        # FR-021f
        ├── saved-view.ts        # FR-021j, FR-021k
        ├── resurface.ts         # FR-007 (R12)
        ├── summary.ts           # About → README sentence → "No description"
        └── merge.ts             # LWW per field + tombstones (R13)
.github/workflows/               # ci.yml, pages.yml, release-pipeline.yml
```

**2. `<org>/repo-digest-data`**: private, no app code. Layout in [contracts/data-repo-files.md](./contracts/data-repo-files.md). Workflows in [contracts/workflows.md](./contracts/workflows.md).

**Structure Decision**: `libs/domain` holds every rule both sides must agree on (gain, weights, matching, merge). Source adapters stay inside `apps/pipeline` because only the pipeline uses them.

## Flow

```text
04:37 SGT  digest.yml (private data repo)
           │ download pipeline.mjs @ PIPELINE_REF
           ▼
  collect (owner/name + display signal)
     GitHub Trending │ Trendshift │ topic search │ HN    each: 30s timeout, failure → failedSources
     │
  enrich: GraphQL repository(owner,name) ×~4  ──► merge by databaseId
     │
  refresh saved + skipped: GraphQL nodes(ids) ──► repo-status.json
     │
  snapshot stars (seen + saved + skipped) ──► starGain() for each candidate
     │
  filter: saved ✗ │ skipped ✗ unless gain ≥ max(2×gainAtSkip, 20)
     │
  score (zero-weight tags add 0, no veto) ──► top 9 relevant + wildcard (highest gain)
     │
  summaries ──► digests/<date>.json (always, even empty) ──► pull --rebase, push (retry ×3)

PWA ─ open / online / 5 s after change / hidden ─► pull files → merge LWW → one commit (retry ×3)
    ─ offline ─► latest fetched digest, labelled with its date
    ─ 401/403 ─► keep outbox, go to Setup
    ─ no digest after 07:30, none queued/running, not yet dispatched today ─► dispatch digest.yml once
```

## Risks

| Risk                                          | Impact                 | Mitigation                                                                     |
| --------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| Scraped markup changes (Trending, Trendshift) | That source drops out  | Fixture tests. FR-009 note. The other 3 sources carry the day                  |
| Schedule delay or drop                        | Late digest (SC-004)   | Off-hour cron + one PWA fallback per day (R2)                                  |
| Token theft                                   | Data repo exposed      | Dedicated origin, meta CSP, no third-party scripts, plain-text rendering (R14) |
| Terms of service for scraping                 | Source must be removed | **Verify** before launch (R4, R5)                                              |
| GraphQL doesn't resolve renamed `owner/name`  | Sighting lost          | REST redirect fallback (R3). **Verify**                                        |
| Brief match queue delay                       | Over 5 min             | "Still searching" state. The spec target is 8 of 10 requests within 5 min      |

## Complexity Tracking

None. The Constitution Check passes.
