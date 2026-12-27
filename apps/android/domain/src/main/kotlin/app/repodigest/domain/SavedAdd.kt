// FR-021e: adding a repo to the saved list by its GitHub URL, without a digest card.
package app.repodigest.domain

// Case is spelled out for names: Kotlin's IGNORE_CASE also folds a few non-ASCII letters, which TypeScript's doesn't.
private val REPO_URL = Regex("""(?i:(?:(?:https?|ssh|git)://)?(?:git@)?(?:www\.)?github\.com)[/:]([A-Za-z0-9_-]+)/([A-Za-z0-9._-]+)(?:[/?#].*)?""")
private val SHORTHAND = Regex("""([A-Za-z0-9_-]+)/([A-Za-z0-9._-]+)""")
private val GIT_SUFFIX = Regex("""\.git$""", RegexOption.IGNORE_CASE)

/**
 * owner/name from any link into a repo (a file, an issue, a clone address) or from plain owner/name.
 * Null when the text is something else, including a link to another site.
 */
fun parseRepoUrl(text: String): String? {
    val trimmed = text.trim { it.isWhitespace() || it == '\uFEFF' } // as JavaScript's trim() does
    val (owner, rawName) = (REPO_URL.matchEntire(trimmed) ?: SHORTHAND.matchEntire(trimmed))?.destructured ?: return null
    val name = rawName.replace(GIT_SUFFIX, "")
    if (name.isEmpty() || name == "." || name == "..") return null
    return "$owner/$name"
}

/**
 * Null when the repo is already in the saved list. One that was removed comes back with its note, status and
 * reviewed mark. The save swipe takes the repo off the board and replaces an earlier skip. It has no tags, so
 * it adds no tag weight of its own.
 */
fun addSaved(state: SavedState, repo: Repository, now: Iso): SavedState? {
    val key = repo.id.toString()
    val existing = state.saved.saved[key]
    if (existing != null && !existing.removed.value) return null
    val entry = existing?.copy(repo = repo, savedAt = now, origin = Origin.Manual, removed = Lww(false, now))
        ?: SavedEntry(repo, now, Origin.Manual, Lww("", now), Lww(Status.ToTry, now), Lww(false, now))
    return SavedState(
        SavedFile(saved = state.saved.saved + (key to entry)),
        SwipesFile(swipes = state.swipes.swipes + (key to SwipeEntry(SwipeAction.Save, now, emptyList(), null))),
    )
}
