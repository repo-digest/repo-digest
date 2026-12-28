// FR-021f: which finished assessment is waiting for the user, and what applying it changes.
package app.repodigest.domain

/** The workflow's own limit (assess/prepare.mjs). */
const val MAX_ASSESSED_REPOS = 10

fun AssessmentRun.plan(saved: SavedFile): VerdictPlan =
    planVerdicts(verdicts.map { ParsedVerdict(it.name, it.verdict, it.reason) }, saved)

/**
 * The oldest run that the user has neither applied nor discarded, without its verdicts on repos that a later run
 * judged again: applying those would put an old verdict over a newer one. `handledAt` is when the last handled run
 * finished. A run whose verdicts are all in the notes already is not waiting: another device, or this one before a
 * reinstall, applied it.
 */
fun waitingRun(file: AssessmentsFile?, handledAt: Iso?, saved: SavedFile): AssessmentRun? {
    val runs = file?.runs.orEmpty()
    return runs.asSequence()
        .mapIndexed { i, run ->
            val judgedLater = runs.drop(i + 1).flatMap { it.verdicts }.map { it.name }.toSet()
            run.copy(verdicts = run.verdicts.filter { it.name !in judgedLater })
        }
        .firstOrNull { run ->
            (handledAt == null || run.finishedAt > handledAt) &&
                run.plan(saved).edits.any { (id, edit) -> saved.saved.getValue(id).note.value != edit.note }
        }
}
