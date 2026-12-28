// FR-021f: which finished assessment is waiting for the user, and what applying it changes.
package app.repodigest.domain

/** The workflow's own limit (assess/prepare.mjs). */
const val MAX_ASSESSED_REPOS = 10

/** One attempt of a run: a run repeated on GitHub keeps its id, and its new verdicts wait again. */
val AssessmentRun.key: String get() = "$id@$finishedAt"

fun AssessmentRun.plan(saved: SavedFile): VerdictPlan =
    planVerdicts(verdicts.map { ParsedVerdict(it.name, it.verdict, it.reason) }, saved)

/**
 * The newest run that the user has neither applied nor discarded, so the answer to the last request comes first.
 * It leaves out verdicts on repos that a later run judged again: applying those would put an old verdict over a
 * newer one. `handled` has the `key` of each run handled on this device, and every run up to `handledAt` counts as handled too.
 * A run whose verdicts are all in the notes already is not waiting: another device, or this one before a reinstall,
 * applied it.
 */
fun waitingRun(file: AssessmentsFile?, handledAt: Iso?, handled: List<String>, saved: SavedFile): AssessmentRun? {
    val judgedLater = mutableSetOf<String>()
    for (run in file?.runs.orEmpty().asReversed()) {
        val open = run.copy(verdicts = run.verdicts.filter { it.name.lowercase() !in judgedLater })
        run.verdicts.mapTo(judgedLater) { it.name.lowercase() }
        if (run.key in handled || (handledAt != null && run.finishedAt <= handledAt)) continue
        if (open.plan(saved).edits.any { (id, edit) -> saved.saved.getValue(id).note.value != edit.note }) return open
    }
    return null
}
