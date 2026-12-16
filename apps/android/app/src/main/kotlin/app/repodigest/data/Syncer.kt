// T017: pull, merge (LWW), one commit, then refresh the digest and the pipeline's files.
// Triggers: app open, network back, 5 s after a change, and the app going to the background (FR-017b).
package app.repodigest.data

import app.repodigest.domain.DigestFile
import app.repodigest.domain.Paths
import app.repodigest.domain.ProfileFile
import app.repodigest.domain.RepoStatusFile
import app.repodigest.domain.SavedFile
import app.repodigest.domain.StarsFile
import app.repodigest.domain.SwipesFile
import app.repodigest.domain.addDays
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
import android.util.Log
import java.io.IOException

class Syncer(
    private val store: AppStore,
    private val scope: CoroutineScope,
    private val client: (token: String) -> GitHubClient,
    private val isOnline: () -> Boolean,
) {
    private val mutex = Mutex()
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
            val profile = mergeProfile(start.data.profile, parseFile(Paths.PROFILE, profileText, ProfileFile.serializer(), ::ProfileFile))
            val swipes = mergeSwipes(start.data.swipes, parseFile(Paths.SWIPES, swipesText, SwipesFile.serializer(), ::SwipesFile))
            val saved = mergeSaved(start.data.saved, parseFile(Paths.SAVED, savedText, SavedFile.serializer(), ::SavedFile))
            val writes = buildList {
                queue(Paths.PROFILE, profileText, ProfileFile.serializer(), profile, profile.tags.isEmpty())
                queue(Paths.SWIPES, swipesText, SwipesFile.serializer(), swipes, swipes.swipes.isEmpty())
                queue(Paths.SAVED, savedText, SavedFile.serializer(), saved, saved.saved.isEmpty())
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
        private const val FALLBACK_AFTER_MINUTES = 7 * 60 + 30
    }
}

