package app.repodigest.data

import android.util.AtomicFile
import app.repodigest.domain.AssessmentRun
import app.repodigest.domain.BATCH_SIZE
import app.repodigest.domain.Card
import app.repodigest.domain.DEFAULT_WEIGHT
import app.repodigest.domain.DataJson
import app.repodigest.domain.LessonEdit
import app.repodigest.domain.Lww
import app.repodigest.domain.Origin
import app.repodigest.domain.RepoId
import app.repodigest.domain.Repository
import app.repodigest.domain.Rules
import app.repodigest.domain.SavedEdit
import app.repodigest.domain.SavedEntry
import app.repodigest.domain.SavedState
import app.repodigest.domain.Status
import app.repodigest.domain.SwipeAction
import app.repodigest.domain.SwipeEntry
import app.repodigest.domain.TagBase
import app.repodigest.domain.TagEntry
import app.repodigest.domain.addSaved
import app.repodigest.domain.editSaved
import app.repodigest.domain.gainAtRemoval
import app.repodigest.domain.gainValue
import app.repodigest.domain.isValidWildcard
import app.repodigest.domain.isWildcard
import app.repodigest.domain.key
import app.repodigest.domain.normalise
import app.repodigest.domain.removeSaved
import app.repodigest.domain.restoreSaved
import app.repodigest.domain.listLessonProject
import app.repodigest.domain.setLessonOutcomes
import app.repodigest.domain.sgDate
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.io.File

/**
 * The app's single source of truth, persisted to one JSON file. Local mutations mark the outbox dirty and
 * ask for a sync (FR-017b) through [onLocalChange].
 */
class AppStore(
    dir: File,
    private val vault: TokenVault?,
    val clock: AppClock,
    scope: CoroutineScope,
) {
    private val file = AtomicFile(File(dir, "state.json"))
    private val _state = MutableStateFlow(AppState())
    val state: StateFlow<AppState> = _state.asStateFlow()
    val value: AppState get() = _state.value

    /** Set by the syncer: called after every local change. */
    var onLocalChange: () -> Unit = {}

    private val writes = Channel<PersistedState>(Channel.CONFLATED)

    init {
        scope.launch(Dispatchers.IO) {
            val persisted = runCatching {
                DataJson.decodeFromString(PersistedState.serializer(), file.readFully().decodeToString())
            }.getOrNull() ?: PersistedState() // first launch, or unreadable: start empty
            val token = vault?.read()
            _state.update { it.copy(loaded = true, data = persisted, token = token) }
            for (next in writes) persist(next)
        }
    }

    private fun persist(data: PersistedState) {
        val out = file.startWrite()
        try {
            out.write(DataJson.encodeToString(PersistedState.serializer(), data).encodeToByteArray())
            file.finishWrite(out)
        } catch (e: Exception) {
            file.failWrite(out)
            throw e
        }
    }

    /** Apply a change to the persisted data and save it. */
    fun update(change: (AppState) -> AppState) {
        val before = _state.value.data
        val after = _state.updateAndGet(change)
        if (after.data != before) writes.trySend(after.data)
    }

    private inline fun MutableStateFlow<AppState>.updateAndGet(f: (AppState) -> AppState): AppState {
        while (true) {
            val prev = value
            val next = f(prev)
            if (compareAndSet(prev, next)) return next
        }
    }

    fun setToken(token: String?) {
        vault?.write(token)
        update { it.copy(token = token, data = it.data.copy(accessExpired = if (token != null) false else it.data.accessExpired)) }
    }

    /** FR-030a: forget the token but keep every unsynced change. */
    fun expireAccess() {
        vault?.write(null)
        update { it.copy(token = null, data = it.data.copy(accessExpired = true)) }
    }

    /**
     * Apply a local change to the latest data (never a stale copy, since sync updates state from another thread).
     * A change that returns null did nothing, so the outbox isn't marked dirty.
     */
    private fun commitLocal(change: (PersistedState) -> PersistedState?): Boolean {
        var changed = false
        update { s ->
            val next = change(s.data)
            changed = next != null
            if (next == null) s else s.copy(data = next.copy(dirty = true), localVersion = s.localVersion + 1)
        }
        if (changed) onLocalChange()
        return changed
    }

    /** FR-023 (add): only real topics or valid wildcard patterns, normalised. */
    fun addTags(names: List<String>) {
        val now = clock.nowIso()
        commitLocal { data ->
            val tags = LinkedHashMap(data.profile.tags)
            for (raw in names) {
                val name = normalise(raw)
                if (name.isEmpty() || (isWildcard(name) && !isValidWildcard(name))) continue
                if (tags[name]?.removed?.value == false) continue
                tags[name] = TagEntry(TagBase(DEFAULT_WEIGHT, now), Lww(false, now))
            }
            data.copy(profile = data.profile.copy(tags = tags))
        }
    }

    /** Removal is a tombstone (like undo), so it syncs and merges the same way. */
    fun removeTag(name: String) {
        val now = clock.nowIso()
        commitLocal { data ->
            val existing = data.profile.tags[name]?.takeIf { !it.removed.value } ?: return@commitLocal null
            data.copy(profile = data.profile.copy(tags = data.profile.tags + (name to existing.copy(removed = Lww(true, now)))))
        }
    }

    /** FR-014: a save writes a swipe and a saved entry; a skip records gainAtSkip. */
    fun recordSwipe(card: Card, save: Boolean) {
        val now = clock.nowIso()
        val key = card.repo.id.toString()
        commitLocal { data ->
            val swipe = SwipeEntry(if (save) SwipeAction.Save else SwipeAction.Skip, now, card.matchedTags, if (save) null else gainValue(card.gain))
            val saved = if (!save) data.saved.saved else data.saved.saved + (key to (data.saved.saved[key]?.copy(removed = Lww(false, now))
                ?: SavedEntry(card.repo, now, Origin.Digest, Lww("", now), Lww(Status.ToTry, now), Lww(false, now))))
            data.copy(swipes = data.swipes.copy(swipes = data.swipes.swipes + (key to swipe)), saved = data.saved.copy(saved = saved))
        }
    }

    /** FR-015: undo writes a tombstone, so it works the same before and after a sync. */
    fun undoSwipe(repoId: RepoId, save: Boolean) {
        val now = clock.nowIso()
        val key = repoId.toString()
        commitLocal { data ->
            val saved = data.saved.saved[key]?.takeIf { save }?.let { data.saved.saved + (key to it.copy(removed = Lww(true, now))) } ?: data.saved.saved
            data.copy(
                swipes = data.swipes.copy(swipes = data.swipes.swipes + (key to SwipeEntry(SwipeAction.None, now, emptyList(), null))),
                saved = data.saved.copy(saved = saved),
            )
        }
    }

    /** FR-021e: save a repo the user looked up by URL. False when it is already in the list. */
    fun addSavedRepo(repo: Repository): Boolean {
        val now = clock.nowIso()
        return commitLocal { data ->
            addSaved(SavedState(data.saved, data.swipes), repo, now)?.let { data.copy(saved = it.saved, swipes = it.swipes) }
        }
    }

    /** FR-019, FR-020, FR-021a: per-field LWW edits keyed by repo id. No-ops write nothing. */
    fun editSavedRepos(edits: Map<String, SavedEdit>) {
        val now = clock.nowIso()
        commitLocal { data -> editSaved(data.saved, edits, now)?.let { data.copy(saved = it) } }
    }

    fun editSavedRepo(repoId: RepoId, edit: SavedEdit) = editSavedRepos(mapOf(repoId.toString() to edit))

    fun setReviewed(repoIds: Collection<RepoId>, reviewed: Boolean) =
        editSavedRepos(repoIds.associate { it.toString() to SavedEdit(reviewed = reviewed) })

    /** FR-021n: set or clear (null) results of lessons, each in one project. No-ops write nothing. */
    fun editLessonOutcomes(edits: List<LessonEdit>) {
        val now = clock.nowIso()
        commitLocal { data -> setLessonOutcomes(data.lessonResults, edits, now)?.let { data.copy(lessonResults = it) } }
    }

    /** FR-021f: the user applied or discarded this run. Device-local: the applied notes are what syncs. */
    fun assessmentHandled(run: AssessmentRun) = update {
        // Only the runs that the file still lists, so this does not grow forever.
        val listed = it.data.assessments?.runs.orEmpty().map { r -> r.key }.toSet()
        it.copy(data = it.data.copy(assessmentsHandled = it.data.assessmentsHandled.filter(listed::contains) + run.key))
    }

    fun setLessonProject(project: String?) = update { it.copy(data = it.data.copy(lessonProject = project)) }

    /** FR-021o: add a project to the list and show it, or remove it and show all of them. */
    fun editLessonProject(project: String, listed: Boolean) {
        setLessonProject(project.takeIf { listed })
        val now = clock.nowIso()
        commitLocal { data -> listLessonProject(data.lessonResults, project, listed, now)?.let { data.copy(lessonResults = it) } }
    }

    fun setAssessmentRules(rules: Rules) = update { it.copy(data = it.data.copy(assessmentRules = rules)) }

    fun dismissAssessmentFailure() = update { it.copy(data = it.data.copy(assessmentFailed = null)) }

    /** FR-005b: reveal the next batch of extra cards. Device-local, so no sync. */
    fun revealMoreCards() = update { s ->
        val digest = s.data.digest ?: return@update s
        val shown = s.data.revealedExtra?.takeIf { it.date == digest.date }?.count ?: 0
        val count = minOf(shown + BATCH_SIZE, digest.extraCards.orEmpty().size)
        s.copy(data = s.data.copy(revealedExtra = RevealedExtra(digest.date, count)))
    }

    /** FR-019a: remove a saved repo and record a skip. Returns the swipe it replaced, for undo. */
    fun removeSavedRepo(repoId: RepoId): RemovedRepo? {
        val now = clock.nowIso()
        val today = sgDate(clock.now())
        var removed: RemovedRepo? = null
        commitLocal { data ->
            val entry = data.saved.saved[repoId.toString()] ?: return@commitLocal null
            val gain = gainAtRemoval(data.stars, repoId, entry.repo.stars, today)
            val removal = removeSaved(SavedState(data.saved, data.swipes), repoId, gain, now) ?: return@commitLocal null
            removed = RemovedRepo(removal.previousSwipe)
            data.copy(saved = removal.state.saved, swipes = removal.state.swipes)
        }
        return removed
    }

    fun undoRemoveSavedRepo(repoId: RepoId, removed: RemovedRepo) {
        val now = clock.nowIso()
        commitLocal { data ->
            restoreSaved(SavedState(data.saved, data.swipes), repoId, removed.previousSwipe, now)
                ?.let { data.copy(saved = it.saved, swipes = it.swipes) }
        }
    }
}

class RemovedRepo(val previousSwipe: SwipeEntry?)
