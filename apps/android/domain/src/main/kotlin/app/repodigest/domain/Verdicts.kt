// FR-021d: read the verdict table an evaluation chat returns (FR-021c) and turn it into saved-repo edits.
package app.repodigest.domain

import kotlinx.serialization.Serializable

@Serializable
enum class Verdict { Adopt, Trial, Watch, Skip }

data class ParsedVerdict(
    /** owner/name as written in the table. */
    val name: String,
    val verdict: Verdict,
    /** One line, without Markdown emphasis. Empty when the table has no reason. */
    val reason: String,
)

// Only the words ignore case: on Android, that option also adds two non-ASCII letters to a class such as [A-Za-z].
private val NAME = Regex("""(?i:github\.com/)?([A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+)""")
internal val VERDICT_LINE = Regex("^$JS_SPACE*(?i:verdict):$JS_SPACE*((?i:adopt|trial|watch|skip))$WORD_END")
private val VERDICT_WORD = Regex("$WORD_START((?i:adopt|trial|watch|skip))$WORD_END")
private val RULE_CELL = Regex("^:?-{2,}:?$")

/** Strip the inline Markdown a chat tends to put in table cells. */
private fun plain(cell: String): String = cell
    .replace(Regex("""\[([^\]]*)\]\([^)]*\)"""), "$1")
    .replace(Regex("[*_`~]"), "")
    .replace("\\|", "|")
    .replace(Regex("<br$JS_SPACE*/?>", RegexOption.IGNORE_CASE), " ")
    .replace(Regex("$JS_SPACE+"), " ")
    .jsTrim()

/** Split a Markdown table row on unescaped pipes. Null for lines that are not table rows. */
private fun cells(line: String): List<String>? {
    val trimmed = line.jsTrim()
    if ('|' !in trimmed) return null
    val parts = trimmed.split(Regex("""(?<!\\)\|""")).toMutableList()
    if (trimmed.startsWith("|")) parts.removeAt(0)
    if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) parts.removeAt(parts.size - 1)
    return parts.map { it.jsTrim() }
}

private fun toVerdict(cell: String): Verdict? =
    VERDICT_WORD.find(plain(cell))?.groupValues?.get(1)?.let { w -> Verdict.entries.first { it.name.equals(w, ignoreCase = true) } }

private fun toName(cell: String): String? =
    (NAME.find(plain(cell)) ?: NAME.find(cell))?.groupValues?.get(1)?.removeSuffix(".git")

private data class Columns(val name: Int, val verdict: Int, val reason: Int)

/**
 * Every Markdown table row naming a repo and a verdict. Columns are found by header (name/repo, verdict,
 * reason/why) when there is one, otherwise by content. A repo listed twice keeps its last row.
 */
fun parseVerdicts(text: String): List<ParsedVerdict> {
    val found = LinkedHashMap<String, ParsedVerdict>()
    var columns: Columns? = null
    for (line in text.split(Regex("\r?\n"))) {
        val row = cells(line)
        if (row == null) {
            columns = null // a table ended
            continue
        }
        if (row.size < 2 || row.all { RULE_CELL.matches(it) }) continue
        val headers = row.map { plain(it).lowercase() }
        val verdictCol = headers.indexOfFirst { Regex("^verdict$WORD_END").containsMatchIn(it) }
        if (verdictCol >= 0) {
            columns = Columns(
                name = headers.indexOfFirst { Regex("^(name|repo|repository|project)$WORD_END").containsMatchIn(it) },
                verdict = verdictCol,
                reason = headers.indexOfFirst { Regex("^(reason|why|rationale|summary)$WORD_END").containsMatchIn(it) },
            )
            continue
        }
        val cols = columns
        val verdictAt = if (cols != null && cols.verdict < row.size) cols.verdict else row.indexOfFirst { toVerdict(it) != null }
        val verdict = if (verdictAt >= 0) toVerdict(row.getOrElse(verdictAt) { "" }) else null
        verdict ?: continue
        val nameAt = if (cols != null && cols.name >= 0) cols.name
        else row.indices.firstOrNull { it != verdictAt && toName(row[it]) != null } ?: -1
        val name = if (nameAt >= 0) toName(row.getOrElse(nameAt) { "" }) else null
        name ?: continue
        var reason = ""
        if (cols != null && cols.reason >= 0) reason = plain(row.getOrElse(cols.reason) { "" })
        else row.forEachIndexed { i, c -> if (i != verdictAt && i != nameAt && plain(c).length > reason.length) reason = plain(c) }
        found.remove(name.lowercase())
        found[name.lowercase()] = ParsedVerdict(name, verdict, reason)
    }
    return found.values.toList()
}

/** The note's verdict line, replacing an earlier one and keeping the rest of the note. */
fun withVerdictNote(note: String, verdict: Verdict, reason: String): String {
    val line = if (reason.isNotEmpty()) "Verdict: ${verdict.name} - $reason" else "Verdict: ${verdict.name}"
    val rest = note.split("\n").filterNot { VERDICT_LINE.containsMatchIn(it.jsTrim()) }.joinToString("\n").jsTrim()
    return if (rest.isNotEmpty()) "$line\n$rest" else line
}

data class MatchedVerdict(val name: String, val verdict: Verdict, val reason: String, val repoId: RepoId)

data class VerdictPlan(
    /** Rows that name a saved repo, in table order. */
    val matched: List<MatchedVerdict>,
    /** Names in the table that are not in the saved list. */
    val unknown: List<String>,
    /** Ready for editSaved(): verdict note line, reviewed, and dropped for Skip. */
    val edits: Map<String, SavedEdit>,
)

fun planVerdicts(verdicts: List<ParsedVerdict>, saved: SavedFile): VerdictPlan {
    val byName = saved.saved.values.filter { !it.removed.value }.associate { it.repo.nameWithOwner.lowercase() to it.repo.id }
    val matched = mutableListOf<MatchedVerdict>()
    val unknown = mutableListOf<String>()
    val edits = LinkedHashMap<String, SavedEdit>()
    for (v in verdicts) {
        val repoId = byName[v.name.lowercase()]
        val entry = repoId?.let { saved.saved[it.toString()] }
        if (repoId == null || entry == null) {
            unknown += v.name
            continue
        }
        matched += MatchedVerdict(entry.repo.nameWithOwner, v.verdict, v.reason, repoId)
        edits[repoId.toString()] = SavedEdit(
            note = withVerdictNote(entry.note.value, v.verdict, v.reason),
            reviewed = true,
            status = if (v.verdict == Verdict.Skip) Status.Dropped else null,
        )
    }
    return VerdictPlan(matched, unknown, edits)
}
