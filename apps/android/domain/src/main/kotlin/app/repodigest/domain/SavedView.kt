// FR-021j-k: what the saved list derives for each repo: whether it matches the search, its verdict, and its assessment.
package app.repodigest.domain

/** Every word of the search is somewhere in the repo's name, description or note. An empty search matches all. */
fun matchesSearch(entry: SavedEntry, search: String): Boolean {
    val text = "${entry.repo.nameWithOwner}\n${entry.repo.description.orEmpty()}\n${entry.note.value}".lowercase()
    return search.lowercase().split(Regex("$JS_SPACE+")).all { it in text }
}

/** The verdict on the note's verdict line, if it has one. */
fun verdictOf(note: String): Verdict? = note.split("\n").firstNotNullOfOrNull { line ->
    VERDICT_LINE.find(line.jsTrim())?.groupValues?.get(1)?.let { word -> Verdict.entries.first { it.name.equals(word, ignoreCase = true) } }
}

/** The newest assessment that judged this repo. */
fun lastRunOf(file: AssessmentsFile?, name: String): AssessmentRun? =
    file?.runs?.lastOrNull { run -> run.verdicts.any { it.name.equals(name, ignoreCase = true) } }

/**
 * The report's path in the data repo, at the repo's own heading (assess/prompt.md asks for `### owner/name`).
 * The anchor is the one that GitHub gives that heading. A report without it opens at its top.
 */
fun repoReportPath(runId: String, name: String): String =
    "${Paths.report(runId)}#${name.lowercase().replace(Regex("[^a-z0-9_-]"), "")}"
