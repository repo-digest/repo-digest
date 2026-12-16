// T044 / FR-019a: removing a saved repo tombstones it and records a skip, so it is treated as skipped from
// that moment (FR-007 resurfacing, FR-024 weights). Undo puts both back.
package app.repodigest.domain

data class SavedState(val saved: SavedFile, val swipes: SwipesFile)

data class Removal(val state: SavedState, val previousSwipe: SwipeEntry?)

/** The gain to record with the skip: starGain() as of the repo's latest snapshot. Unknown counts as 0. */
fun gainAtRemoval(stars: StarsFile?, repoId: RepoId, starsAtSave: Long, today: DigestDate): Long {
    val history = stars?.repos?.get(repoId.toString())?.history.orEmpty()
    val latest = history.maxOfOrNull { it.date }
    val now = starTrend(history, starsAtSave).stars
    return gainValue(starGain(history, latest ?: today, now))
}

/** Null when the repo is not in the saved list. */
fun removeSaved(state: SavedState, repoId: RepoId, gainAtSkip: Long, now: Iso): Removal? {
    val key = repoId.toString()
    val entry = state.saved.saved[key]?.takeIf { !it.removed.value } ?: return null
    val previous = state.swipes.swipes[key]
    // A digest save carries the card's tags, so the skip lowers them (FR-024); a brief save has none (FR-028).
    val skip = SwipeEntry(
        SwipeAction.Skip, now,
        if (previous?.action == SwipeAction.Save) previous.matchedTags else emptyList(),
        gainAtSkip,
    )
    return Removal(
        SavedState(
            SavedFile(saved = state.saved.saved + (key to entry.copy(removed = Lww(true, now)))),
            SwipesFile(swipes = state.swipes.swipes + (key to skip)),
        ),
        previous,
    )
}

/** Undo a removal: saved again, and its swipe is what it was, re-stamped so it wins LWW. */
fun restoreSaved(state: SavedState, repoId: RepoId, previousSwipe: SwipeEntry?, now: Iso): SavedState? {
    val key = repoId.toString()
    val entry = state.saved.saved[key]?.takeIf { it.removed.value } ?: return null
    val swipe = previousSwipe?.copy(at = now) ?: SwipeEntry(SwipeAction.None, now, emptyList(), null)
    return SavedState(
        SavedFile(saved = state.saved.saved + (key to entry.copy(removed = Lww(false, now)))),
        SwipesFile(swipes = state.swipes.swipes + (key to swipe)),
    )
}
