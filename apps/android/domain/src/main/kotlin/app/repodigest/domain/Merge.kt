// R13 / FR-017a: the latest timestamp wins per field; tombstones are ordinary LWW values.
package app.repodigest.domain

import kotlinx.serialization.KSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer

/** Deterministic tie-break, so every device converges on the same value. */
private fun <T> later(a: T, aAt: Iso, b: T, bAt: Iso, serializer: KSerializer<T>): T {
    if (aAt != bAt) return if (aAt > bAt) a else b
    return if (stableStringify(serializer, a) >= stableStringify(serializer, b)) a else b
}

fun <T> mergeLww(a: Lww<T>, b: Lww<T>, value: KSerializer<T>): Lww<T> =
    later(a, a.updatedAt, b, b.updatedAt, Lww.serializer(value))

private fun <V> mergeRecords(a: Map<String, V>, b: Map<String, V>, merge: (V, V) -> V): Map<String, V> {
    val out = LinkedHashMap(a)
    for ((key, bv) in b) out[key] = out[key]?.let { merge(it, bv) } ?: bv
    return out
}


private fun mergeTag(a: TagEntry, b: TagEntry) = TagEntry(
    base = later(a.base, a.base.setAt, b.base, b.base.setAt, TagBase.serializer()),
    removed = mergeLww(a.removed, b.removed, Boolean.serializer()),
)

fun mergeProfile(a: ProfileFile, b: ProfileFile) = ProfileFile(tags = mergeRecords(a.tags, b.tags, ::mergeTag))

fun mergeSwipes(a: SwipesFile, b: SwipesFile) =
    SwipesFile(swipes = mergeRecords(a.swipes, b.swipes) { x, y -> later(x, x.at, y, y.at, SwipeEntry.serializer()) })

private fun mergeSavedEntry(a: SavedEntry, b: SavedEntry): SavedEntry {
    val head = later(a, a.savedAt, b, b.savedAt, SavedEntry.serializer())
    // Optional field: a side without it lost to any edit, so the other side wins.
    val reviewed = if (a.reviewed != null && b.reviewed != null) mergeLww(a.reviewed, b.reviewed, Boolean.serializer())
    else a.reviewed ?: b.reviewed
    return SavedEntry(
        repo = head.repo,
        savedAt = head.savedAt,
        origin = head.origin,
        note = mergeLww(a.note, b.note, String.serializer()),
        status = mergeLww(a.status, b.status, Status.serializer()),
        removed = mergeLww(a.removed, b.removed, Boolean.serializer()),
        reviewed = reviewed,
    )
}

fun mergeSaved(a: SavedFile, b: SavedFile) = SavedFile(saved = mergeRecords(a.saved, b.saved, ::mergeSavedEntry))

fun mergeLessonOutcomes(a: LessonOutcomesFile, b: LessonOutcomesFile) =
    LessonOutcomesFile(
        outcomes = mergeRecords(a.outcomes, b.outcomes) { x, y ->
            mergeRecords(x, y) { v, w -> mergeLww(v, w, LessonOutcome.serializer().nullable) }
        },
        projects = mergeRecords(a.projects, b.projects) { x, y -> mergeLww(x, y, Boolean.serializer()) },
    )
