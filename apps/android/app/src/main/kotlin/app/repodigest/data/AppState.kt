package app.repodigest.data

import app.repodigest.domain.AssessmentStage
import app.repodigest.domain.AssessmentsFile
import app.repodigest.domain.DigestDate
import app.repodigest.domain.DigestFile
import app.repodigest.domain.Iso
import app.repodigest.domain.LessonOutcomesFile
import app.repodigest.domain.LessonsFile
import app.repodigest.domain.ProfileFile
import app.repodigest.domain.RepoStatusFile
import app.repodigest.domain.Rules
import app.repodigest.domain.SavedFile
import app.repodigest.domain.StarsFile
import app.repodigest.domain.SwipesFile
import kotlinx.serialization.Serializable

/**
 * What the device keeps between launches. The "outbox" is the device's copy of every app-owned file plus a
 * dirty flag; sync merges it with the remote copy (LWW), so undo and edits behave the same before and after.
 */
@Serializable
data class PersistedState(
    val profile: ProfileFile = ProfileFile(),
    val swipes: SwipesFile = SwipesFile(),
    val saved: SavedFile = SavedFile(),
    /** FR-021n: what verifying the lessons showed. */
    val lessonResults: LessonOutcomesFile = LessonOutcomesFile(),
    val dirty: Boolean = false,
    /** Latest fetched digest (FR-016), and its ETag so a digest rebuilt the same day is fetched again. */
    val digest: DigestFile? = null,
    val digestEtag: String? = null,
    /** FR-021b: the pipeline's star snapshots, for current stars and the daily trend of saved repos. */
    val stars: StarsFile? = null,
    val starsEtag: String? = null,
    /** T042: archived / unavailable flags for saved repos. */
    val repoStatus: RepoStatusFile? = null,
    val repoStatusEtag: String? = null,
    /** FR-021f: finished assessments, the one in progress, and the last that failed. */
    val assessments: AssessmentsFile? = null,
    val assessmentsEtag: String? = null,
    /** FR-021l: the lessons of all assessments. */
    val lessons: LessonsFile? = null,
    val lessonsEtag: String? = null,
    /** The project that the Lessons screen shows. Null means all of them. */
    val lessonProject: String? = null,
    val assessing: AssessmentRequest? = null,
    val assessmentFailed: AssessmentRequest? = null,
    /** From older app versions, which kept only a time: every run that finished up to then is handled. */
    val assessmentHandledAt: Iso? = null,
    /** The `key` of the runs that the user applied or discarded here. */
    val assessmentsHandled: List<String> = emptyList(),
    /** The user's last choice. */
    val assessmentRules: Rules = Rules.Work,
    /** FR-005b: how many of that digest's extra cards this device has revealed. */
    val revealedExtra: RevealedExtra? = null,
    /** R2: at most one fallback dispatch per day per device. */
    val lastDispatchDate: DigestDate? = null,
    /** FR-030a: the token stopped working; setup asks for a new one and keeps the outbox. */
    val accessExpired: Boolean = false,
)

/** An assessment that this device started. */
@Serializable
data class AssessmentRequest(val runId: Long, val repos: Int)

@Serializable
data class RevealedExtra(val date: DigestDate, val count: Int)

enum class SyncStatus { Idle, Syncing, Offline, Error }

data class AppState(
    val loaded: Boolean = false,
    val token: String? = null,
    val data: PersistedState = PersistedState(),
    val syncStatus: SyncStatus = SyncStatus.Idle,
    val syncError: String? = null,
    val lastSyncedAt: Iso? = null,
    /** FR-021i: how far the assessment in progress is. Null until GitHub was asked. */
    val assessmentStage: AssessmentStage? = null,
    /** Bumped on every local change, so sync can tell whether edits happened while it ran. */
    val localVersion: Long = 0,
)
