// FR-021i: how far a running assessment is. GitHub reports its steps; the time inside a step is an estimate.
package app.repodigest.domain

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import java.time.Duration
import java.time.Instant
import kotlin.math.floor

/** The parts of GitHub's "list jobs for a workflow run" answer that are read. */
@Serializable
data class RunJob(
    val name: String,
    val status: String,
    val conclusion: String? = null,
    @SerialName("started_at") val startedAt: Iso? = null,
    @SerialName("completed_at") val completedAt: Iso? = null,
    val steps: List<RunStep> = emptyList(),
)

@Serializable
data class RunStep(val name: String, val status: String, @SerialName("started_at") val startedAt: Iso? = null)

/** In the order they happen. */
@Serializable
enum class StageName(val text: String) {
    @SerialName("queued") Queued("Waiting for GitHub to start."),
    @SerialName("preparing") Preparing("Getting the code ready."),
    @SerialName("reading") Reading("Claude is reading the code."),
    @SerialName("saving") Saving("Saving the verdicts.");

    /** Usual seconds, measured on real runs. Claude reads the repos of one run in one go. */
    internal fun usualSeconds(repos: Int): Int = when (this) {
        Queued -> 10
        Preparing -> 20
        Reading -> 80 + 40 * repos
        Saving -> 20
    }
}

/** `since` is when the stage began, by GitHub's clock. Null when that is not known. */
@Serializable
data class AssessmentStage(val name: StageName, val since: Iso?)

/** `percent` is 2 to 99: only the verdicts themselves mean that it is done. */
data class AssessmentProgress(val percent: Int, val text: String)

/** The names in assess.yml: the job and the step in which Claude reads the repos. */
private const val ASSESS_JOB = "assess"
private const val ASSESS_STEP = "Assess"

fun assessmentStage(jobs: List<RunJob>): AssessmentStage {
    val job = jobs.find { it.name == ASSESS_JOB }
    // A job that waits for a machine can have a `started_at` already.
    if (job?.startedAt == null || (job.status != "in_progress" && job.status != "completed")) return AssessmentStage(StageName.Queued, null)
    if (job.conclusion == "success") return AssessmentStage(StageName.Saving, job.completedAt)
    val step = job.steps.find { it.name == ASSESS_STEP }
    if (step?.startedAt != null && (step.status == "in_progress" || step.status == "completed")) {
        return AssessmentStage(StageName.Reading, step.startedAt)
    }
    return AssessmentStage(StageName.Preparing, job.startedAt)
}

/** A null stage means that GitHub was not asked yet. */
fun assessmentProgress(stage: AssessmentStage?, repos: Int, now: Instant): AssessmentProgress {
    val name = stage?.name ?: StageName.Queued
    val stages = StageName.entries
    val usual = name.usualSeconds(repos)
    // Never negative: this device's clock can be behind GitHub's.
    val spent = stage?.since?.let { Duration.between(Instant.parse(it), now).toMillis().floorDiv(1000L).coerceAtLeast(0) } ?: 0L
    // Up to 90% of the stage in its usual time, then ever slower, so the bar never stops or runs ahead.
    val part = if (spent <= usual) 0.9 * spent / usual else 0.99 - 0.09 * usual / spent
    val before = stages.take(name.ordinal).sumOf { it.usualSeconds(repos) }
    val percent = floor(100 * (before + part * usual) / stages.sumOf { it.usualSeconds(repos) }).toInt()
    val left = (usual - spent).coerceAtLeast(0) + stages.drop(name.ordinal + 1).sumOf { it.usualSeconds(repos) }
    val time = when {
        name == StageName.Queued -> "" // Nobody knows: another run can be in front.
        name == StageName.Saving -> " Almost done."
        spent > 1.5 * usual -> " This takes longer than usual."
        left >= 90 -> " About ${(left + 30) / 60} min left."
        else -> " About a minute left."
    }
    return AssessmentProgress(percent.coerceIn(2, 99), name.text + time)
}
