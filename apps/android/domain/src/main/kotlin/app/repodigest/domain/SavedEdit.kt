// FR-019, FR-020, FR-021a: edits to saved repos. Each field is its own LWW value, so only the fields that
// actually change get a new timestamp, and edits on two devices merge per field (FR-017a).
package app.repodigest.domain

data class SavedEdit(val note: String? = null, val status: Status? = null, val reviewed: Boolean? = null)

/** Notes are stored trimmed, so stray whitespace never counts as an edit. */
fun normaliseNote(note: String): String = note.jsTrim()

/** Apply edits keyed by repo id. Returns null when nothing changed, so a no-op never marks the outbox dirty. */
fun editSaved(file: SavedFile, edits: Map<String, SavedEdit>, now: Iso): SavedFile? {
    val saved = LinkedHashMap(file.saved)
    var changed = false
    for ((key, edit) in edits) {
        val existing = saved[key] ?: continue
        var next = existing
        edit.note?.let(::normaliseNote)?.takeIf { it != existing.note.value }?.let { next = next.copy(note = Lww(it, now)) }
        edit.status?.takeIf { it != existing.status.value }?.let { next = next.copy(status = Lww(it, now)) }
        edit.reviewed?.takeIf { it != existing.isReviewed }?.let { next = next.copy(reviewed = Lww(it, now)) }
        if (next != existing) {
            saved[key] = next
            changed = true
        }
    }
    return if (changed) SavedFile(saved = saved) else null
}
