// T017: pull, merge (LWW), one commit, then refresh the digest and the pipeline's files.
// Triggers: app open, network back, 5 s after a change, and the app going to the background (FR-017b).
package app.repodigest.data

import app.repodigest.domain.AssessmentsFile
import app.repodigest.domain.DigestFile
import app.repodigest.domain.LessonOutcomesFile
import app.repodigest.domain.LessonsFile
import app.repodigest.domain.Paths
import app.repodigest.domain.ProfileFile
import app.repodigest.domain.RepoStatusFile
import app.repodigest.domain.Rules
import app.repodigest.domain.SavedFile
import app.repodigest.domain.StarsFile
import app.repodigest.domain.SwipesFile
import app.repodigest.domain.addDays
import app.repodigest.domain.assessmentStage
import app.repodigest.domain.mergeLessonOutcomes
import app.repodigest.domain.mergeProfile
import app.repodigest.domain.mergeSaved
import app.repodigest.domain.mergeSwipes
import app.repodigest.domain.parseFile
import app.repodigest.domain.sgDate
import app.repodigest.domain.sgMinutes
import app.repodigest.domain.stableStringify
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerializationException
import android.util.Log
import java.io.IOException

class Syncer(
    private val store: AppStore,
    private val scope: CoroutineScope,
    private val client: (token: String) -> GitHubClient,
    private val isOnline: () -> Boolean,
    /** The assessment that this device started has ended: its verdicts are in the store, or it failed. */
    private val onAssessmentEnd: (AssessmentRequest) -> Unit = {},
) {
    private val mutex = Mutex()
    private val starting = Mutex()
    @Volatile private var rerun = false
    private var debounce: Job? = null

    /** Sync 5 s after the last change. */
    fun schedule() {
        debounce?.cancel()
        debounce = scope.launch {
            delay(DEBOUNCE_MS)
            syncNow()
        }
    }

    /**
     * Run a sync and wait for it. Calls that arrive while one runs are folded into one more pass, which they
     * wait for; so does a sync that saw local changes land while it ran.
     */
    suspend fun syncNow() {
        rerun = true
        mutex.withLock {
            while (rerun) {
                rerun = false
                run()
            }
        }
    }

    private suspend fun run() {
        val token = store.value.token ?: return
        if (!isOnline()) {
            store.update { it.copy(syncStatus = SyncStatus.Offline) }
            return
        }
        store.update { it.copy(syncStatus = SyncStatus.Syncing, syncError = null) }
        val github = client(token)
        try {
            pushLocalChanges(github)
            refreshDigest(github)
            refreshStars(github)
            refreshRepoStatus(github)
            refreshAssessments(github)
            refreshLessons(github)
            maybeDispatchDigest(github)
            store.update { it.copy(syncStatus = SyncStatus.Idle, lastSyncedAt = store.clock.nowIso()) }
        } catch (e: AccessError) {
            Log.w(TAG, "sync: access refused", e)
            // FR-030a: keep unsynced changes, send the user back to setup.
            store.expireAccess()
            store.update { it.copy(syncStatus = SyncStatus.Error, syncError = e.message) }
        } catch (e: IOException) {
            Log.w(TAG, "sync: network", e)
            store.update { it.copy(syncStatus = if (isOnline()) SyncStatus.Error else SyncStatus.Offline, syncError = e.message) }
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            Log.w(TAG, "sync failed", e)
            store.update { it.copy(syncStatus = SyncStatus.Error, syncError = e.message ?: e.toString()) }
        }
    }

    private suspend fun pushLocalChanges(github: GitHubClient) {
        for (attempt in 1..MAX_ATTEMPTS) {
            val start = store.value
            val profileText = github.readFile(Paths.PROFILE)
            val swipesText = github.readFile(Paths.SWIPES)
            val savedText = github.readFile(Paths.SAVED)
            val outcomesText = github.readFile(Paths.LESSON_OUTCOMES)
            val profile = mergeProfile(start.data.profile, parseFile(Paths.PROFILE, profileText, ProfileFile.serializer(), ::ProfileFile))
            val swipes = mergeSwipes(start.data.swipes, parseFile(Paths.SWIPES, swipesText, SwipesFile.serializer(), ::SwipesFile))
            val saved = mergeSaved(start.data.saved, parseFile(Paths.SAVED, savedText, SavedFile.serializer(), ::SavedFile))
            val outcomes = mergeLessonOutcomes(
                start.data.lessonResults, parseFile(Paths.LESSON_OUTCOMES, outcomesText, LessonOutcomesFile.serializer(), ::LessonOutcomesFile),
            )
            val writes = buildList {
                queue(Paths.PROFILE, profileText, ProfileFile.serializer(), profile, profile.tags.isEmpty())
                queue(Paths.SWIPES, swipesText, SwipesFile.serializer(), swipes, swipes.swipes.isEmpty())
                queue(Paths.SAVED, savedText, SavedFile.serializer(), saved, saved.saved.isEmpty())
                queue(Paths.LESSON_OUTCOMES, outcomesText, LessonOutcomesFile.serializer(), outcomes, outcomes.outcomes.isEmpty() && outcomes.projects.isEmpty())
            }
            try {
                github.commitFiles(writes, "sync: ${writes.joinToString(", ") { it.path }}")
            } catch (e: RefMovedError) {
                if (attempt < MAX_ATTEMPTS) continue // re-read, re-merge, retry
                throw e
            }
            // Fold in anything changed locally while we were syncing.
            var changedMeanwhile = false
            store.update { current ->
                changedMeanwhile = current.localVersion != start.localVersion
                val d = current.data
                current.copy(data = d.copy(
                    profile = if (changedMeanwhile) mergeProfile(d.profile, profile) else profile,
                    swipes = if (changedMeanwhile) mergeSwipes(d.swipes, swipes) else swipes,
                    saved = if (changedMeanwhile) mergeSaved(d.saved, saved) else saved,
                    lessonResults = if (changedMeanwhile) mergeLessonOutcomes(d.lessonResults, outcomes) else outcomes,
                    dirty = changedMeanwhile,
                ))
            }
            if (changedMeanwhile) rerun = true
            return
        }
    }

    private fun <T> MutableList<FileWrite>.queue(path: String, remote: String?, serializer: KSerializer<T>, value: T, isEmpty: Boolean) {
        val content = stableStringify(serializer, value)
        if (content != remote && !(remote == null && isEmpty)) add(FileWrite(path, content))
    }

    /**
     * FR-016 / FR-018: keep the latest fetched digest; a newer one replaces (expires) the older. Today's is
     * re-checked on every sync, since it can be rebuilt during the day.
     */
    private suspend fun refreshDigest(github: GitHubClient) {
        val today = sgDate(store.clock.now())
        val current = store.value.data.digest
        val candidates = if (current != null) listOf(today) else listOf(today, addDays(today, -1))
        for (date in candidates) {
            val path = Paths.digest(date)
            when (val found = github.readFileIfChanged(path, store.value.data.digestEtag.takeIf { current?.date == date })) {
                Fetched.Unchanged -> return
                Fetched.Missing -> continue
                is Fetched.Found -> {
                    val digest = parseFile(path, found.text, DigestFile.serializer()) { DigestFile(date = date, generatedAt = "", cards = emptyList(), failedSources = emptyList()) }
                    store.update { s ->
                        val cur = s.data.digest
                        if (cur == null || digest.date >= cur.date) s.copy(data = s.data.copy(digest = digest, digestEtag = found.etag)) else s
                    }
                    return
                }
            }
        }
    }

    /** Pipeline-written files the app only reads. Usually a free 304; a missing file clears the cached copy. */
    private suspend fun <T> refreshPipelineFile(
        github: GitHubClient, path: String, serializer: KSerializer<T>, empty: () -> T,
        cached: T?, etag: String?, store: (T?, String?) -> Unit,
    ) {
        when (val found = github.readFileIfChanged(path, etag.takeIf { cached != null })) {
            Fetched.Unchanged -> Unit
            Fetched.Missing -> store(null, null)
            is Fetched.Found -> store(parseFile(path, found.text, serializer, empty), found.etag)
        }
    }

    private suspend fun refreshStars(github: GitHubClient) {
        val d = store.value.data
        refreshPipelineFile(github, Paths.STARS, StarsFile.serializer(), ::StarsFile, d.stars, d.starsEtag) { v, e ->
            store.update { it.copy(data = it.data.copy(stars = v, starsEtag = e)) }
        }
    }

    private suspend fun refreshRepoStatus(github: GitHubClient) {
        val d = store.value.data
        refreshPipelineFile(github, Paths.REPO_STATUS, RepoStatusFile.serializer(), ::RepoStatusFile, d.repoStatus, d.repoStatusEtag) { v, e ->
            store.update { it.copy(data = it.data.copy(repoStatus = v, repoStatusEtag = e)) }
        }
    }

    /** FR-021l: the lessons of all assessments. A refusal keeps the last known ones and never stops the sync. */
    private suspend fun refreshLessons(github: GitHubClient) {
        val d = store.value.data
        try {
            refreshPipelineFile(github, Paths.LESSONS, LessonsFile.serializer(), ::LessonsFile, d.lessons, d.lessonsEtag) { v, e ->
                store.update { it.copy(data = it.data.copy(lessons = v, lessonsEtag = e)) }
            }
        } catch (e: GitHubError) {
            Log.w(TAG, "lessons not read", e)
        } catch (e: AccessError) {
            Log.w(TAG, "lessons not read", e)
        }
    }

    /** FR-021f: finished assessments, and whether the one this device started has ended. */
    private suspend fun refreshAssessments(github: GitHubClient) {
        // Asked first: a run that ended before the file was read has its verdicts in it.
        val request = store.value.data.assessing
        val ended = request != null && hasEnded(github, request.runId)
        if (request != null && !ended) refreshStage(github, request)
        val d = store.value.data
        refreshPipelineFile(github, Paths.ASSESSMENTS, AssessmentsFile.serializer(), ::AssessmentsFile, d.assessments, d.assessmentsEtag) { v, e ->
            store.update { it.copy(data = it.data.copy(assessments = v, assessmentsEtag = e)) }
        }
        var end: AssessmentRequest? = null
        store.update { s ->
            val saved = s.data.assessments?.runs.orEmpty().map { it.id }.toSet()
            // A failed run can still succeed when the user runs it again on GitHub.
            val failed = s.data.assessmentFailed?.takeIf { it.runId.toString() !in saved }
            val running = s.data.assessing
            val succeeded = running != null && running.runId.toString() in saved
            // Set on every try: the update can run more than once.
            end = running?.takeIf { succeeded || (it == request && ended) }
            when {
                end == null -> s.copy(data = s.data.copy(assessmentFailed = failed))
                succeeded -> s.copy(data = s.data.copy(assessing = null, assessmentFailed = failed))
                else -> s.copy(data = s.data.copy(assessing = null, assessmentFailed = end))
            }
        }
        end?.let(onAssessmentEnd)
    }

    /** Only for the progress bar, so a problem keeps the last known stage and never stops the sync. */
    private suspend fun refreshStage(github: GitHubClient, request: AssessmentRequest) {
        try {
            val stage = assessmentStage(github.runJobs(request.runId))
            store.update { if (it.data.assessing == request) it.copy(assessmentStage = stage) else it }
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            Log.w(TAG, "assessment progress not read", e)
        }
    }

    /** A deleted run has ended too. Any other refusal must not stop the sync: runs.json still tells of a success. */
    private suspend fun hasEnded(github: GitHubClient, runId: Long): Boolean = try {
        github.runConclusion(runId) != null
    } catch (e: GitHubError) {
        Log.w(TAG, "assessment run not read", e)
        e.status == 404
    } catch (e: AccessError) {
        Log.w(TAG, "assessment run not read", e)
        false
    }

    /**
     * Look only at the assessment in progress, without the rest of a sync. A network problem is ignored: the next
     * look, or the next sync, tries again.
     */
    suspend fun checkAssessment() = mutex.withLock {
        val token = store.value.token
        if (token == null || store.value.data.assessing == null || !isOnline()) return@withLock
        try {
            val github = client(token)
            refreshAssessments(github)
            refreshLessons(github)
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            Log.w(TAG, "assessment check failed", e)
        }
    }

    /**
     * FR-021f: assess these saved repos in the data repo. Syncs first, because the workflow reads the saved list
     * from the data repo. Returns what went wrong, or null when the run started.
     */
    suspend fun startAssessment(repos: List<String>, rules: Rules): String? = starting.withLock {
        syncNow()
        if (store.value.data.assessing != null) return "An assessment is already running." // started twice, e.g. after a tab switch
        val token = store.value.token ?: return "GitHub refused the token."
        if (store.value.data.dirty || store.value.syncStatus != SyncStatus.Idle) return "Your saved list could not sync, so nothing was started. Try again."
        try {
            val runId = client(token).startWorkflow(ASSESS_WORKFLOW, mapOf("repos" to repos.joinToString(" "), "rules" to rules.key))
            store.update { it.copy(data = it.data.copy(assessing = AssessmentRequest(runId, repos.size), assessmentFailed = null), assessmentStage = null) }
            null
        } catch (e: AccessError) {
            Log.w(TAG, "assessment refused", e)
            "Your GitHub token may not start workflows. It needs Actions read and write."
        } catch (e: GitHubError) {
            Log.w(TAG, "assessment refused", e)
            if (e.status == 404) "The data repo has no $ASSESS_WORKFLOW workflow yet." else "GitHub said no (HTTP ${e.status}). Try again."
        } catch (e: SerializationException) {
            Log.w(TAG, "assessment: unexpected answer", e)
            "The assessment started, but GitHub did not say as which run. Its verdicts show up here when it ends."
        } catch (e: IOException) {
            Log.w(TAG, "assessment: network", e)
            "Could not reach GitHub. Check your connection."
        }
    }

    /** R2: if today's digest is missing after 07:30 SGT, dispatch digest.yml once per day per device. */
    private suspend fun maybeDispatchDigest(github: GitHubClient) {
        val now = store.clock.now()
        val today = sgDate(now)
        val d = store.value.data
        if (d.digest?.date == today || sgMinutes(now) < FALLBACK_AFTER_MINUTES || d.lastDispatchDate == today) return
        if (github.hasActiveRun("digest.yml")) return
        store.update { it.copy(data = it.data.copy(lastDispatchDate = today)) } // first, so a failing dispatch isn't retried on every open
        github.dispatchWorkflow("digest.yml")
    }

    companion object {
        const val DEBOUNCE_MS = 5_000L
        private const val TAG = "RepoDigest"
        private const val MAX_ATTEMPTS = 3
        private const val ASSESS_WORKFLOW = "assess.yml"
        private const val FALLBACK_AFTER_MINUTES = 7 * 60 + 30
    }
}

