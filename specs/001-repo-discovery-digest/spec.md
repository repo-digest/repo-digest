# Feature Specification: Personal Repo Discovery Digest

> **Platforms:** a native Android app in `apps/android` replaced the web app on 2026-12-16.
> The web app in `apps/web` returned on 2026-12-28, and the user can use either one.
> Where this document says PWA, web app or browser, read both apps.

**Feature Branch**: `001-repo-discovery-digest`

**Created**: 2026-12-13

**Status**: Draft (revised after independent review, 2026-12-13)

**Input**: User description: "The intent is to have an easily accesible mobile app/webapp that allows us to save, discover github projects that seem interesting or pose use in project."

## Clarifications

### Session 2026-12-13

- Q: Which repos should count as relevant enough to appear in the daily digest? → A: Tag match with weight > 0, plus 1 of 10 slots reserved for a wildcard: the candidate with the highest star gain, even with no tag match.
- Q: Should a tag's weight be able to drop to zero from skips? → A: No. Skips stop at a small minimum above zero; only the user can set a tag to zero.
- Q: If the same saved repo is edited on two devices offline, which edit wins on sync? → A: Latest edit wins per field (note and status resolve separately).
- Q: Which Hacker News posts count as a sighting of a repo? → A: Any story linking to a GitHub repo, posted in the last 24 hours, with at least 50 points.
- Q: When may a skipped repo return to the digest? → A: When its star gain reaches at least 2× the gain recorded at the time of the skip, with a minimum of 20 stars (floor added during planning).

## User Scenarios & Testing _(mandatory)_

### User Story 1 - Daily swipe digest (Priority: P1)

Each morning the user opens the app and gets up to 10 cards, one GitHub repository per card.
Each card says what the repository does, why it is trending, and how it fits the user's stack.
The user swipes to save or skip each card.
On first launch, the user sets a few interest tags (e.g. React, NestJS, AI agents) so cards can show fit.

**Why this priority**: Discovery is the core job. Without it, there is nothing to save or organise.

**Independent Test**: Set tags, open the app after the daily digest time, and swipe through the cards. This delivers value even if saving only adds the repository to a plain list.

**Acceptance Scenarios**:

1. **Given** tags are set and today's digest is ready, **When** the user opens the app, **Then** up to 10 unswiped cards appear, one at a time.
2. **Given** a card is shown, **When** the user reads it, **Then** it shows a one-line summary, the sources where the repository was spotted, its star gain (or the source's own signal when the gain is unknown), and which of the user's tags it matches.
3. **Given** a card is shown, **When** the user swipes save or skip, **Then** the next card appears and the choice is recorded.
4. **Given** the user just swiped, **When** they tap undo, **Then** the last card returns and its choice is removed, whether or not the choice had already synced.
5. **Given** the user has no network, **When** they open the app, **Then** the unswiped cards of the most recently fetched digest appear, labelled with that digest's date, and swipes are kept until the network returns.

---

### User Story 2 - Manage saved repositories (Priority: P2)

The user opens a list of saved repositories.
They add a personal note and set a status: to try, tried, using, or dropped.

**Why this priority**: Saving only helps if the user can come back to a saved repository and track what they did with it.

**Independent Test**: Save a few repositories, then open the saved list, add notes, and change statuses. The changes persist after a reload and on another device.

**Acceptance Scenarios**:

1. **Given** the user saved a repository, **When** they open the saved list, **Then** it appears with status "to try".
2. **Given** a saved repository, **When** the user edits its note or status, **Then** the change persists and appears on the user's other devices.
3. **Given** the saved list, **When** the user filters by status, **Then** only repositories with that status appear.
4. **Given** a saved repository, **When** the user removes it from the list, **Then** it disappears from the list and is treated as skipped.
5. **Given** an evaluation's verdict table, **When** the user pastes it into the saved list and applies it, **Then** each named repository's note holds its verdict and reason, it is marked reviewed, and a Skip verdict sets its status to dropped.
6. **Given** the link of a public GitHub repository, **When** the user adds it to the saved list, **Then** it appears there with status "to try", like a repository saved from a card.
7. **Given** selected saved repositories, **When** the user assesses them and the run ends, **Then** the app shows that the verdicts are ready, and applying them has the same effect as pasting them.
8. **Given** an assessment that fails, **When** the app learns of it, **Then** it says so with a link to the run, and no saved repository changes.
9. **Given** lessons from several assessments, **When** the user verifies some in Claude Code and pastes the results table, **Then** each named lesson shows its result and reason on all of the user's devices.
10. **Given** a lesson that is proven in one project and rejected in another, **When** the user switches between the two projects, **Then** each project shows its own result, and its tabs count only its own results.

---

### User Story 3 - Personalisation that the user can see (Priority: P3)

Swipes adjust how much each tag counts toward future picks.
A settings screen shows every tag with its learned weight.
The user can edit or reset any weight, and add or remove tags.

**Why this priority**: It improves picks over time. P1 works without it, using the starting tags only.

**Independent Test**: Save several repositories that match one tag, then open settings. That tag's weight has gone up. Resetting it restores the default.

**Acceptance Scenarios**:

1. **Given** the user saves a card, **When** the next digest is built, **Then** the weights of that card's matching tags have increased.
2. **Given** the user skips a card, **When** the next digest is built, **Then** the weights of that card's matching tags have decreased.
3. **Given** the settings screen, **When** the user edits or resets a weight, **Then** the next digest uses the new value.
4. **Given** the user removed a tag on one device, **When** another device syncs, **Then** the tag stays removed.

---

### User Story 4 - Find repositories for a project (Priority: P4)

The user saves one or more project briefs.
A brief is a name plus keywords and filters (e.g. language, minimum stars).
From a brief's view, the user taps "Find matches" and gets up to 10 matching repositories.
Each match can be saved like a digest card.

**Why this priority**: It's useful, but it runs on demand and is separate from the daily habit.

**Independent Test**: Create a brief, tap "Find matches", and check that the results match the keywords and filters.

**Acceptance Scenarios**:

1. **Given** a saved brief, **When** the user taps "Find matches", **Then** up to 10 repositories that match its keywords and filters appear, within 5 minutes for at least 8 of 10 requests. Until then the view shows a "still searching" state.
2. **Given** match results, **When** the user saves one, **Then** it appears in the saved list (User Story 2).
3. **Given** match results, **When** the user views the daily digest, **Then** the matches do not appear there.

---

### Edge Cases

- **Thin day**: If fewer than 9 repositories pass the relevance bar, the digest shows fewer tag-matched cards plus the wildcard. It never adds filler.
- **Missed days**: Unswiped cards expire when the next digest is ready. Old cards never pile up.
- **Offline with no new digest**: The app shows the unswiped cards of the most recently fetched digest, labelled with its date. They expire once a newer digest is fetched.
- **Source failure**: If a source fails, the digest is built from the other sources. The app shows a note such as "Trendshift unavailable today".
- **All sources fail**: That day's digest is empty and lists every source as failed. The app shows that no cards are available today. The previous day's cards expire as usual (FR-018).
- **Same repository on several sources**: It appears as one card that lists every source.
- **Renamed repository**: It is treated as the same repository, so saves, skips and history carry over.
- **Unknown star gain**: When no star count from the past 1–7 days exists (e.g. first time seen), the gain is unknown. The card shows the source's own signal (e.g. GitHub Trending rank, HN points) in its place.
- **Empty "About" text**: The card uses the first real sentence of the README, skipping badges and headings. If there is none, the card shows "No description".
- **Skipped repository trends again**: It stays hidden unless its star gain reaches at least the larger of 2× the gain at the time of the skip and 20 stars (FR-007). A repository skipped with a gain of 0 or unknown needs 20 stars to return.
- **Removed from saved list**: The repository is treated as skipped from that moment (FR-019a).
- **Saved repository deleted or archived upstream**: It stays in the saved list, marked as unavailable or archived.
- **Brief with no matches**: The view says no matches were found and suggests broader keywords.
- **Undo after sync**: Undo still works. Other devices see the card as unswiped after their next sync.
- **Edits on two devices**: The latest edit wins per field. A status change on one device and a note edit on the other both survive.
- **New device**: Before setup, the app shows only the setup screen.
- **Access expired or revoked**: The app returns to the setup screen and keeps any changes not yet synced.

## Requirements _(mandatory)_

### Functional Requirements

**Digest**

- **FR-001**: System MUST build one digest per day, ready by 07:00 Singapore time (UTC+08:00).
- **FR-002**: System MUST collect candidates from GitHub Trending, Trendshift, GitHub topic search (using the user's tags), and Hacker News.
- **FR-002a**: A Hacker News sighting MUST be a story that links to a GitHub repository, was posted in the 24 hours before the pipeline runs, and has at least 50 points. Its signal is the story's points.
- **FR-003**: System MUST merge sightings of the same repository into one candidate, identified by its canonical GitHub identity.
- **FR-004**: System MUST rank candidates by the user's tag weights and star gain, and select at most 10 for the digest.
- **FR-005**: System MUST fill up to 9 slots with candidates that pass the relevance bar (see Assumptions).
- **FR-005a**: System MUST fill 1 slot with a wildcard: the candidate with the highest star gain that was not already selected, whether or not it matches any tag. Ties go to the candidate seen on more sources, then to the one with more stars.
- **FR-005b**: System MUST also rank every remaining candidate into further batches of the same shape (9 relevant picks continuing down the ranking, plus the next wildcard), with no limit. Once the user has swiped every card shown, they MUST be able to ask for the next batch. No repository appears in more than one batch. A card that matches none of the user's tags MUST say so, and the request MUST say when the next batch has no tag matches.
- **FR-006**: System MUST exclude repositories that are currently in the saved list.
- **FR-007**: System MUST exclude repositories the user skipped, unless the repository's star gain reaches at least the larger of 2× the gain recorded at the time of the skip and 20 stars.
- **FR-008**: System MUST record, every day, the star counts of every repository seen that day and of every saved or skipped repository.
- **FR-009**: System MUST note in the digest any source that failed that day.
- **FR-009a**: System MUST produce a digest every day, even an empty one when all sources fail.
  When GitHub answers for only some of the repos found, the digest is built from those.

**Card**

- **FR-010**: Each card MUST show a one-line summary taken from the repository's "About" text. If that is empty, it MUST use the first real README sentence. If that is also empty, it MUST show "No description".
- **FR-011**: Each card MUST show the sources where the repository was spotted, and its star gain. When the gain is based on fewer than 7 days, the card MUST say so. When the gain is unknown, the card MUST show the source's own signal instead.
- **FR-012**: Each card MUST show which of the user's tags match the repository's topics, primary language, or declared dependencies. The wildcard card MUST be labelled "Wildcard" and show any tags it does match.
- **FR-013**: Each card MUST link to the repository on GitHub.

**Swiping**

- **FR-014**: Users MUST be able to save or skip a card by swiping.
- **FR-015**: Users MUST be able to undo their last swipe, before or after it has synced.
- **FR-016**: System MUST let the user view and swipe the unswiped cards of the most recently fetched digest without a network connection, labelled with that digest's date.
- **FR-017**: System MUST sync offline swipes, notes and status changes when the network returns, without losing any.
- **FR-017a**: When two devices change the same field (a note, a status, the swipe on one card, or a tag), the edit with the latest timestamp MUST win. Different fields MUST resolve separately.
- **FR-017b**: While online, changes MUST sync within 1 minute of the last change, and before the app goes to the background where the platform allows.
- **FR-018**: Unswiped cards MUST expire when the next digest is ready.

**Saved repositories**

- **FR-019**: Users MUST be able to add and edit a personal note on each saved repository.
- **FR-019a**: Users MUST be able to remove a repository from the saved list. A removed repository MUST be treated as skipped at that moment (FR-007, FR-024).
- **FR-020**: Users MUST be able to set a status on each saved repository: to try, tried, using, or dropped. The default is "to try".
- **FR-021**: Users MUST be able to filter the saved list by status.
- **FR-021a**: Users MUST be able to mark a saved repository as reviewed, and unmark it. The mark syncs like a note or status (FR-017a). Repositories saved before this existed count as not reviewed.
- **FR-021b**: The saved list MUST be sorted by star count, highest first, with reviewed repositories after all unreviewed ones. It MUST show each repository's stars and its daily trend: the stars gained or lost per day between its two latest snapshots, marked as up or down. With no snapshot yet, the list shows the count at save time and no trend.
- **FR-021c**: Users MUST be able to select saved repositories with checkboxes and copy them to the clipboard as JSON (name, link, description, language, topics, stars, daily trend, archived, saved date, status, and the note when present), to paste into a chat for evaluation.
  The JSON MUST lead with a standard evaluation prompt (assess claims, usefulness, functionality and maturity, health and trust, and fit, then give an Adopt / Trial / Watch / Skip verdict per repository) and the user's active interest tags as context. A shortcut MUST select every repository not yet reviewed, and the selection MUST be markable as reviewed in one step.
- **FR-021d**: Users MUST be able to paste the verdict table from an evaluation (FR-021c) back into the saved list.
  Each table row that names a saved repository MUST set a verdict line in its note, "Verdict: <verdict> - <reason>", replacing any earlier verdict line and keeping the rest of the note.
  It MUST also mark the repository reviewed (FR-021a), and set its status to dropped when the verdict is Skip. Adopt, Trial and Watch leave the status unchanged, since status records what the user did.
  Before anything changes, the app MUST show each matched repository with its verdict, and list any names it does not recognise. The changes sync like any note or status edit (FR-017a).
- **FR-021e**: Users MUST be able to add a public GitHub repository to the saved list by its URL, without a digest card.
  Any link into the repository works, as do a clone address and plain `owner/name`. Text that is not one of these is refused before any lookup.
  The app looks the repository up on GitHub, follows a rename, and says so when there is no such public repository or it is already saved.
  An added repository behaves like any saved repository. One that was removed earlier returns with its note, status and reviewed mark. Adding a repository MUST NOT add tag weight of its own. It replaces an earlier skip, so the effect of that skip on tag weights goes too.
- **FR-021f**: Users MUST be able to assess 1 to 10 selected saved repositories from the app.
  An assessment runs Claude in the user's own data repo and gives each repository one verdict with a reason (FR-021d), and one full report.
  Before each run the user picks work rules or personal rules, and the app remembers the last choice.
  The app MUST show that a run is in progress, that it failed, or that its verdicts are ready.
  It MUST change no saved repository until the user looks at the verdicts and applies them. The user can also discard them.
  When several runs wait, the app offers the newest first, without the verdicts on repositories that a later run judged again.
- **FR-021g**: Users MUST be able to share the JSON export (FR-021c) and an assessment's verification prompt to another app.
  Text that another app shares to repo-digest MUST open in the verdict preview (FR-021d), or in the results preview when it holds the results of lessons (FR-021n).
  This applies to the Android app. In the web app the user copies and pastes instead.
- **FR-021h**: An assessment MUST use only the Claude token stored in that user's own data repo.
  The app, its public repo and its releases MUST NOT contain or ask for a Claude token.
- **FR-021i**: While an assessment runs, the app MUST show a progress bar with the stage that GitHub reports and, once it has started, an estimate of the time left.
  When it ends while the user is not looking at the app, the app MUST show a notification with the verdicts, or that it failed.
  The Android app also shows the progress as a notification. The web app can notify only while the browser keeps its page, because there is no push server.
- **FR-021j**: Users MUST be able to search the saved list by name, description and note, on the device and as they type.
  A repository matches when it contains every word of the search. The search and the status filter (FR-021) apply together, and the count on each filter follows the search.
  Selected repositories MUST stay selected when the search or the filter hides them, and the app MUST say how many of them it does not show.
- **FR-021k**: The saved list MUST show an action only when the user can use it.
  A closed card shows the name, stars, trend, one line of the description, the verdict, the status and the reviewed mark. Opening it shows the full note and the actions on that repository.
  The actions on selected repositories appear when at least one is selected.
  For each repository that one of the 20 kept assessments judged, the card and the verdict preview MUST link to that repository's part of the report.
- **FR-021l**: The app MUST show the lessons of all assessments in one list, and the user MUST be able to search it and filter it by result (FR-021o).
  A lesson is one idea to copy or mistake to avoid. It shows where the user could apply it, its effort, and each source with its evidence: measured, observed or claimed.
  When a later assessment finds a lesson that is already in the list, that lesson MUST get another source instead of a second entry.
  Lessons without a result in the chosen project come first, and within them those with the strongest evidence.
- **FR-021m**: Users MUST be able to select lessons and take one prompt that verifies them to a local Claude Code session.
  The prompt MUST ask for a check of each source, a look for what the user already does, and then a trial with a pass line that is set before the trial.
  It MUST ask for the user's yes before the trials and before each change to a real setup.
  It MUST name the chosen project, and give the results of other projects as hints only.
- **FR-021n**: Users MUST be able to paste the results table of a verification and look at what it matched before they apply it.
  A result is Proven, Not proven, Already do this or Rejected, with a reason. The user can also set or clear a result by hand.
  The table names the project of each result. The preview MUST show that name, and the user MUST be able to correct it.
  A result syncs like a note or status (FR-017a). In the Android app, results that another app shares MUST open in this preview.
- **FR-021o**: A lesson MUST keep one result for each project, and the user MUST be able to choose the project that the list shows.
  A result can also hold everywhere. It then counts in every project that has no result of its own for that lesson.
  For one project, the tabs are To verify and the four results. For all projects, they are Not tried, Tried and Mixed results, and each card shows the result of each project.
  A project is in the list when the user added it, or when it has a result. The list syncs, and the user can remove a project that has no result.
  Which project is chosen stays on the device.
- **FR-022**: Saved data MUST appear on all of the user's set-up devices.

**Personalisation**

- **FR-023**: Users MUST be able to add and remove interest tags. A removal MUST stay removed on all devices.
- **FR-024**: A save from the digest MUST increase the weight of each tag that the card matched. A skip MUST decrease it, but never below the minimum weight.
- **FR-024a**: Only the user can set a tag's weight to zero. A tag at zero adds nothing to ranking. It MUST NOT block a repository that matches another tag.
- **FR-025**: Users MUST be able to view every tag's weight, edit it, and reset it to the default.

**Project briefs**

- **FR-026**: Users MUST be able to create, edit and delete project briefs. Each brief has a name, keywords, and optional filters (language, minimum stars).
- **FR-027**: Users MUST be able to request matches for a brief and get up to 10 results, within 5 minutes for at least 8 of 10 requests. Until results arrive, the view MUST show a "still searching" state.
- **FR-028**: Users MUST be able to save a match. It then behaves like any saved repository. Saving a match MUST NOT change tag weights.
- **FR-029**: Brief matches MUST NOT appear in the daily digest.

**Access and data**

- **FR-030**: Each device MUST need a one-time setup before use. The access it grants MUST be limited to the user's own data.
- **FR-030a**: When a device's access expires or is revoked, the app MUST return to setup and keep changes not yet synced.
- **FR-031**: The user's tags, weights, swipes, saves, notes and briefs MUST be private to the user. No other site or app MUST be able to read the device's access.
- **FR-032**: System MUST run at $0 per month. Assessments (FR-021f) are optional and use a Claude subscription that the user already has.

### Key Entities

- **Repository**: A GitHub repository. Canonical identity, About text, README opening, topics, primary language, declared dependencies, archived flag.
- **Star snapshot**: A repository's star count on a given day. Used to compute star gain.
- **Sighting**: A record that a source surfaced a repository on a given day, with that source's signal (rank, points, stars today).
- **Digest**: One day's set of 0–10 cards, every other candidate as extra cards the user can ask for (FR-005b), plus notes about failed sources.
- **Card**: A repository shown in a digest, with its summary, sightings, star gain and matched tags.
- **Interest tag**: A topic the user cares about, with a current weight. All tags share one default weight and one minimum weight that skips cannot go below.
- **Swipe**: A save or skip on a card, or a repository added by URL, with a timestamp. A skip also records the repository's star gain at that time. Swipes drive weights and skip rules only.
- **Saved repository**: The single record of what the user has saved, with a note and a status. Removing one is recorded, not deleted.
- **Project brief**: A name, keywords and filters. Has zero or more match results.
- **Match result**: A repository returned for a brief, with the time of the search.

## Success Criteria _(mandatory)_

### Measurable Outcomes

- **SC-001**: One month after launch, the user opens the app on at least 5 days a week.
- **SC-002**: One month after launch, the user saves at least 2 repositories a week.
- **SC-003**: The user can decide on a card in under 10 seconds without opening GitHub.
- **SC-004**: The digest is ready by 07:00 Singapore time on at least 95% of days.
- **SC-005**: No offline swipe, note or status change is lost after sync, except an older edit to the same field that a newer edit replaced (FR-017a).
- **SC-006**: Running cost stays at $0 every month.

## Assumptions

- **Single user**: There is one user. No sign-up, sharing or multi-user features.
- **Relevance bar**: A candidate qualifies if it matches at least one interest tag whose weight is above zero. One extra wildcard slot ignores tags (FR-005a).
- **Star gain**: Stars today minus stars on the recorded day closest to 7 days ago, using only a record 1–7 days old. When that record is under 7 days old, the gain is scaled to 7 days. With no such record, the gain is unknown and counts as 0 for ranking, the wildcard and skip records. Source signals are for display only.
- **Success tracking**: SC-001 and SC-002 are checked by hand from the sync history (days with activity, saves per week). The app adds no tracking feature.
- **Source access**: The listed sources stay reachable without payment, and their terms allow personal, low-volume reading. Trendshift's paid API is not used.
- **No AI in v1**: Summaries and fit come from repository data and rules, not an LLM. Optional LLM summaries may come in a later version. The one exception is the optional assessment of saved repositories (FR-021f), which the user starts.
- **Out of scope for v1**: Verifying repository claims or running repository code, Reddit and other sources, push notifications, and multiple users.
- **Platform**: An installable web app on phone and laptop meets the "easily accessible" goal.
