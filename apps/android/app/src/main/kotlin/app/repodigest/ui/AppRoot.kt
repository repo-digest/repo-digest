package app.repodigest.ui

import android.Manifest
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.repodigest.BuildConfig
import app.repodigest.MainActivity
import app.repodigest.RepoDigestApp
import app.repodigest.data.AccessError
import app.repodigest.data.AppState
import app.repodigest.data.GitHubError
import app.repodigest.data.SyncStatus
import app.repodigest.data.TopicHit
import app.repodigest.domain.LessonEdit
import app.repodigest.domain.LessonOutcome
import app.repodigest.domain.LessonResult
import app.repodigest.domain.LessonSource
import app.repodigest.domain.Lines
import app.repodigest.domain.Paths
import app.repodigest.domain.SavedEdit
import app.repodigest.domain.Status
import app.repodigest.domain.board
import app.repodigest.domain.evaluationExport
import app.repodigest.domain.evaluationExportJson
import app.repodigest.domain.SavedRow
import app.repodigest.domain.lastRunOf
import app.repodigest.domain.lessonProjects
import app.repodigest.domain.lessonPrompt
import app.repodigest.domain.lessonRows
import app.repodigest.domain.parseLessonResults
import app.repodigest.domain.projectLabel
import app.repodigest.domain.toProject
import app.repodigest.domain.triedProjects
import app.repodigest.domain.plan
import app.repodigest.domain.repoReportPath
import app.repodigest.domain.sgDate
import app.repodigest.domain.starTrend
import app.repodigest.domain.waitingRun
import app.repodigest.receptionist.ReceptionistDock
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import androidx.core.net.toUri

/** How long a message stays. One with Undo stays longer. */
private const val NOTICE_MS = 5_000L
private const val UNDO_MS = 12_000L

enum class Tab(val label: String) { Today("Today"), Saved("Saved"), Lessons("Lessons"), Tags("Tags") }

/** Text that another app shares is a verification's results, or else an evaluation's verdicts. */
private fun isLessonReply(text: String) = parseLessonResults(text).isNotEmpty()

@Composable
fun AppRoot(app: RepoDigestApp) {
    val state by app.store.state.collectAsStateWithLifecycle()
    if (!state.loaded) return Box(Modifier.fillMaxSize().woodWall())
    val hasTags = state.data.profile.activeTags.isNotEmpty()
    // Setup first: a token, then at least one tag. The tag step stays until the user says Done.
    var inSetup by rememberSaveable { mutableStateOf(state.token == null || !hasTags) }
    if (state.token == null || (!hasTags && !inSetup)) inSetup = true
    val topics = remember(state.token) { appTopics(app, state.token) }
    LaunchedEffect(state.token) { app.avatar.ensure(state.token?.let(app::client)) }
    val context = LocalContext.current
    val animate = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) != 0f }

    Column(Modifier.fillMaxSize().woodWall().imePadding()) {
        if (inSetup) {
            Box(Modifier.weight(1f).statusBarsPadding()) {
                SetupFlow(app, state, topics) { inSetup = false }
            }
            Dock(app, animate, Modifier.windowInsetsPadding(WindowInsets.navigationBars))
        } else {
            MainScreens(app, state, topics, animate)
        }
    }
}

/** The receptionist steps aside while the keyboard is up, so the field being typed in keeps the room. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Dock(app: RepoDigestApp, animate: Boolean, modifier: Modifier = Modifier) {
    if (WindowInsets.isImeVisible) return
    val line by app.receptionist.line.collectAsStateWithLifecycle()
    val minimized by app.receptionist.minimized.collectAsStateWithLifecycle()
    val avatar by app.avatar.status.collectAsStateWithLifecycle()
    ReceptionistDock(
        line, minimized, avatar, animate,
        onMinimized = app.receptionist::setMinimized,
        onPoke = { app.receptionist.say(Lines.poke()) },
        onAvatarFail = { app.avatar.fail("She couldn't be drawn: $it") },
        modifier = modifier,
    )
}

@Composable
private fun SetupFlow(app: RepoDigestApp, state: AppState, topics: Topics, onDone: () -> Unit) {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val pad = PaddingValues(0.dp)
    if (state.token == null) {
        LaunchedEffect(state.data.accessExpired) { app.receptionist.say(Lines.setupToken(state.data.accessExpired)) }
        TokenStep(BuildConfig.DATA_REPO, state.data.accessExpired, busy, error, pad) { token ->
            busy = true
            error = null
            scope.launch {
                try {
                    app.client(token).checkAccess()
                    app.store.setToken(token)
                    // In the app's scope: this screen (and its scope) goes away as soon as setup is done.
                    app.scope.launch { app.syncer.syncNow() } // pushes anything kept while access was expired
                    // Re-entering a token after access expired: the tags are already here, so skip the tag step.
                    if (app.store.value.data.profile.activeTags.isNotEmpty()) onDone()
                } catch (e: AccessError) {
                    error = "That token was rejected. Check it and try again."
                } catch (e: GitHubError) {
                    error = if (e.status == 404) "That token can't see ${BuildConfig.DATA_REPO}." else "GitHub said no (HTTP ${e.status}). Try again."
                } catch (e: Exception) {
                    if (e is kotlinx.coroutines.CancellationException) throw e
                    android.util.Log.w("RepoDigest", "setup: access check failed", e)
                    error = "Could not reach GitHub. Check your connection."
                } finally {
                    busy = false
                }
            }
        }
    } else {
        LaunchedEffect(Unit) { app.receptionist.say(Lines.setupTags()) }
        TagStep(state.data.profile.activeTags, topics, pad, { app.store.addTags(listOf(it)) }, app.store::removeTag) {
            if (app.store.value.data.dirty) app.scope.launch { app.syncer.syncNow() }
            onDone()
        }
    }
}

@Composable
private fun ColumnScope.MainScreens(app: RepoDigestApp, state: AppState, topics: Topics, animate: Boolean) {
    var tab by rememberSaveable { mutableStateOf(Tab.Today) }
    val context = LocalContext.current
    val shared by app.sharedText.collectAsStateWithLifecycle()
    LaunchedEffect(shared) { shared?.let { tab = if (isLessonReply(it)) Tab.Lessons else Tab.Saved } }
    val tapped by app.assessmentTapped.collectAsStateWithLifecycle()
    LaunchedEffect(tapped) { if (tapped) tab = Tab.Saved }
    LaunchedEffect(state.syncStatus) {
        when (state.syncStatus) {
            SyncStatus.Offline -> app.receptionist.say(Lines.offline())
            SyncStatus.Error -> app.receptionist.say(Lines.syncFailed())
            else -> Unit
        }
    }
    var pickingRepos by remember { mutableStateOf(false) }
    var pickingLessons by remember { mutableStateOf(false) }
    Header(state.syncStatus)
    Box(Modifier.weight(1f).fillMaxWidth()) {
        val pad = PaddingValues(bottom = 8.dp)
        when (tab) {
            Tab.Today -> TodayTab(app, state, pad) { open(context, it) }
            Tab.Saved -> SavedTab(app, state, pad, { pickingRepos = it }) { open(context, it) }
            Tab.Lessons -> LessonsTab(app, state, pad, { pickingLessons = it }) { open(context, it) }
            Tab.Tags -> {
                val avatar by app.avatar.status.collectAsStateWithLifecycle()
                LaunchedEffect(Unit) { app.receptionist.say(Lines.tags(state.data.profile.activeTags.size)) }
                TagsScreen(
                    state.data.profile.activeTags, topics, avatar, pad, { app.store.addTags(listOf(it)) }, app.store::removeTag,
                ) { app.avatar.retry(state.token?.let(app::client)) }
            }
        }
    }
    // A bar for picked repos or lessons takes her place.
    val picking = (tab == Tab.Saved && pickingRepos) || (tab == Tab.Lessons && pickingLessons)
    if (!picking) Dock(app, animate)
    NavigationBar(containerColor = Guild.wood950, windowInsets = WindowInsets.navigationBars) {
        Tab.entries.forEach { t ->
            NavigationBarItem(
                selected = tab == t, onClick = { tab = t },
                icon = { Icon(when (t) { Tab.Today -> GuildIcons.Scroll; Tab.Saved -> GuildIcons.Chest; Tab.Lessons -> GuildIcons.Notes; Tab.Tags -> GuildIcons.Banner }, null, Modifier.size(24.dp)) },
                label = { Text(t.label, style = MaterialTheme.typography.labelLarge) },
                colors = NavigationBarItemDefaults.colors(
                    selectedIconColor = Guild.ink, selectedTextColor = Guild.gold300, indicatorColor = Guild.gold400,
                    unselectedIconColor = Guild.onWoodSoft, unselectedTextColor = Guild.onWoodSoft,
                ),
            )
        }
    }
}

@Composable
private fun Header(sync: SyncStatus) {
    Row(
        Modifier.fillMaxWidth().background(Guild.wood950.copy(alpha = 0.6f)).statusBarsPadding().padding(horizontal = 16.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(GuildIcons.Crest, null, Modifier.size(30.dp), tint = Guild.gold400)
        Box(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text("Repo Digest", style = MaterialTheme.typography.titleLarge, color = Guild.gold200)
            Text("ADVENTURERS' GUILD", style = MaterialTheme.typography.labelSmall, color = Guild.onWoodSoft)
        }
        Text(
            when (sync) {
                SyncStatus.Syncing -> "Syncing…"
                SyncStatus.Offline -> "Offline"
                SyncStatus.Error -> "Sync failed"
                SyncStatus.Idle -> ""
            },
            Modifier.semantics { liveRegion = LiveRegionMode.Polite },
            color = if (sync == SyncStatus.Error) Guild.crimson400 else Guild.onWoodSoft, style = MaterialTheme.typography.bodySmall,
        )
    }
}

@Composable
private fun TodayTab(app: RepoDigestApp, state: AppState, pad: PaddingValues, open: (String) -> Unit) {
    val digest = state.data.digest
    val revealed = state.data.revealedExtra?.takeIf { it.date == digest?.date }?.count ?: 0
    val b = digest?.let { board(it, state.data.swipes, revealed) }
    val isToday = digest?.date == sgDate(app.clock.now())
    var last by remember { mutableStateOf<LastSwipe?>(null) }
    // She greets once per digest: the board's size and anything notable on top.
    var greetedFor by rememberSaveable { mutableStateOf<String?>(null) }
    LaunchedEffect(digest?.date) {
        val key = digest?.date ?: "none"
        if (greetedFor == key) return@LaunchedEffect
        greetedFor = key
        val r = app.receptionist
        when {
            digest == null || b == null -> r.say(Lines.noDigest())
            b.unswiped.isEmpty() -> r.say(Lines.boardEmpty(b.next.isNotEmpty()))
            else -> r.say(Lines.greet(b.unswiped.size, isToday, b.unswiped.first(), app.clock.now().atZone(java.time.ZoneId.systemDefault()).hour))
        }
    }
    TodayScreen(
        digest, b, isToday, last, pad,
        onChoose = { card, save ->
            app.store.recordSwipe(card, save)
            last = LastSwipe(card.repo.id, save)
            val next = b?.unswiped?.getOrNull(1)
            app.receptionist.say(Lines.chose(save, next, b?.moreLabel != null))
        },
        onUndo = {
            last?.let { app.store.undoSwipe(it.repoId, it.save) }
            app.receptionist.say(Lines.undo())
            last = null
        },
        onMore = {
            app.store.revealMoreCards()
            app.receptionist.say(Lines.more(b?.next?.size ?: 0))
        },
        onOpen = { open(it.repo.url) },
    )
}

@Composable
private fun SavedTab(app: RepoDigestApp, state: AppState, pad: PaddingValues, onPicking: (Boolean) -> Unit, open: (String) -> Unit) {
    val context = LocalContext.current
    val d = state.data
    val all = d.saved.saved.values.filter { !it.removed.value }.map { entry ->
        val key = entry.repo.id.toString()
        val status = d.repoStatus?.repos?.get(key)
        SavedRowUi(
            // With isArchived overlaid from meta/repo-status.json, so the badge and the export agree.
            entry = if (status != null) entry.copy(repo = entry.repo.copy(isArchived = status.isArchived)) else entry,
            trend = starTrend(d.stars?.repos?.get(key)?.history, entry.repo.stars),
            reviewed = entry.isReviewed,
            unavailable = status?.unavailable ?: false,
            assessed = lastRunOf(d.assessments, entry.repo.nameWithOwner) != null,
        )
    }.sortedWith(compareBy<SavedRowUi> { it.reviewed }.thenByDescending { it.trend.stars }.thenBy { it.entry.repo.nameWithOwner })
    val search = rememberTextFieldState()
    var openId by rememberSaveable { mutableStateOf<Long?>(null) }
    var filterName by rememberSaveable { mutableStateOf<String?>(null) }
    var selected by rememberSaveable { mutableStateOf(listOf<Long>()) }
    var notice by remember { mutableStateOf<Notice?>(null) }
    var openPanel by rememberSaveable { mutableStateOf<SavedPanel?>(null) }
    var lookup by remember { mutableStateOf<Job?>(null) }
    var addError by remember { mutableStateOf<String?>(null) }
    var starting by remember { mutableStateOf(false) }
    var startError by remember { mutableStateOf<String?>(null) }
    // A chat's reply, shared from another app: straight into the preview.
    var sharedReply by rememberSaveable { mutableStateOf<String?>(null) }
    val incoming by app.sharedText.collectAsStateWithLifecycle()
    LaunchedEffect(incoming) {
        val text = incoming?.takeUnless(::isLessonReply) ?: return@LaunchedEffect
        app.sharedText.value = null
        sharedReply = text
        openPanel = SavedPanel.PasteVerdicts
        notice = null
    }
    val waiting = waitingRun(d.assessments, d.assessmentHandledAt, d.assessmentsHandled, d.saved)
    val run = waiting ?: d.assessments?.runs?.lastOrNull()
    val runPlan = run?.plan(d.saved)
    // A tap on a notification opens the newest verdicts, also when older ones are open. For a run that failed or still
    // runs, it shows the line that says so: verdicts that wait from an earlier run are not the answer.
    var taps by remember { mutableIntStateOf(0) }
    val tapped by app.assessmentTapped.collectAsStateWithLifecycle()
    LaunchedEffect(tapped) {
        if (!tapped) return@LaunchedEffect
        app.assessmentTapped.value = false
        val ready = waiting != null && d.assessing == null && d.assessmentFailed == null
        if (ready) taps++
        if (ready || openPanel == SavedPanel.Assessment) {
            openPanel = SavedPanel.Assessment.takeIf { ready }
            notice = null
        }
    }
    // Asked when it is of use: the first time that an assessment starts.
    val askToNotify = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) {}
    // The run that was opened: one that finishes meanwhile must not take its place under the user's finger.
    val opened = remember(openPanel, run == null, taps) { run?.let { it to (waiting != null) } }
    val assessment = when {
        d.assessing != null -> AssessmentStatus.Running(d.assessing.repos, state.assessmentStage)
        d.assessmentFailed != null -> AssessmentStatus.Failed
        waiting != null && runPlan != null -> AssessmentStatus.Ready(runPlan.matched.size)
        run != null -> AssessmentStatus.Handled
        else -> AssessmentStatus.None
    }
    val filter = filterName?.let(Status::valueOf)
    // Again when the list stops or starts being empty, so she never calls a filled ledger empty.
    LaunchedEffect(all.isEmpty()) { app.receptionist.say(Lines.saved(all.size, all.count { !it.reviewed })) }
    val ui = SavedUi(all, filter, selected.toSet(), notice, openPanel, assessment, run != null, search, openId, app.clock::now)
    LaunchedEffect(ui.picked.isNotEmpty()) { onPicking(ui.picked.isNotEmpty()) }
    NoticeTimer(notice) { notice = null }
    val pickedJson = { evaluationExportJson(evaluationExport(ui.picked.map { SavedRow(it.entry, it.trend) }, d.profile.activeTags, app.clock.nowIso())) }
    SavedScreen(
        ui,
        object : SavedActions {
            override fun filter(status: Status?) {
                filterName = status?.name; notice = null
            }
            override fun toggle(id: Long) {
                selected = if (id in selected) selected - id else selected + id; notice = null
            }
            override fun pick(ids: List<Long>) {
                selected = (selected + ids).distinct(); notice = null
            }
            override fun clearPicks() {
                selected = emptyList()
            }
            override fun toggleOpen(id: Long) {
                openId = id.takeIf { it != openId }
            }
            override fun openReport(row: SavedRowUi) {
                val name = row.entry.repo.nameWithOwner
                lastRunOf(d.assessments, name)?.let { open(dataRepoUrl(repoReportPath(it.id, name))) }
            }
            override fun copy() {
                copy(context, "Saved repos", pickedJson())
                notice = Notice("Copied ${plural(ui.picked.size, "repo")} as JSON.")
            }
            override fun share() = share(context, "Saved repos", pickedJson())
            override fun openRun() {
                d.assessmentFailed?.let { open("https://github.com/${BuildConfig.DATA_REPO}/actions/runs/${it.runId}") }
            }
            override fun dismissFailure() = app.store.dismissAssessmentFailure()
            override fun markReviewed() {
                val picked = ui.picked
                app.store.setReviewed(picked.map { it.entry.repo.id }, true)
                notice = Notice("Marked ${plural(picked.size, "repo")} as reviewed.")
                selected = emptyList()
            }
            override fun openPanel(panel: SavedPanel) {
                openPanel = panel; notice = null; addError = null; startError = null; sharedReply = null
            }
            override fun open(row: SavedRowUi) = open(row.entry.repo.url)
            override fun note(row: SavedRowUi, note: String) = app.store.editSavedRepo(row.entry.repo.id, SavedEdit(note = note))
            override fun status(row: SavedRowUi, status: Status) = app.store.editSavedRepo(row.entry.repo.id, SavedEdit(status = status))
            override fun reviewed(row: SavedRowUi, reviewed: Boolean) = app.store.setReviewed(listOf(row.entry.repo.id), reviewed)
            override fun remove(row: SavedRowUi) {
                val repo = row.entry.repo
                val removed = app.store.removeSavedRepo(repo.id) ?: return
                selected = selected - repo.id
                notice = Notice("Removed ${repo.nameWithOwner}.") {
                    app.store.undoRemoveSavedRepo(repo.id, removed)
                    notice = Notice("Restored ${repo.nameWithOwner}.")
                }
            }
        },
        pad,
    ) { panel ->
        val readClipboard = { readClipboard(context) }
        when (panel) {
            SavedPanel.PasteVerdicts -> PasteVerdicts(d.saved, sharedReply, readClipboard, { edits: Map<String, SavedEdit>, n: Int ->
                app.store.editSavedRepos(edits)
                openPanel = null
                notice = Notice("Applied ${plural(n, "verdict")}.")
            }) { openPanel = null }
            SavedPanel.Assess -> StartAssessment(ui.picked.size, ui.picked.filter { it.unavailable }.map { it.entry.repo.nameWithOwner }, d.assessmentRules, starting, startError, app.store::setAssessmentRules, {
                val picked = ui.picked
                starting = true
                startError = null
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) askToNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
                // In the app's scope: leaving this screen must not stop a run between GitHub's answer and the store.
                app.scope.launch {
                    try {
                        startError = app.syncer.startAssessment(picked.map { it.entry.repo.nameWithOwner }, d.assessmentRules)
                        if (startError == null) {
                            openPanel = null
                            selected = emptyList()
                        }
                    } finally {
                        starting = false
                    }
                }
            }) { openPanel = null }
            SavedPanel.Assessment -> opened?.let { (shown, isWaiting) ->
                val plan = shown.plan(d.saved)
                val handled = { text: String ->
                    app.store.assessmentHandled(shown)
                    openPanel = null
                    notice = Notice(text)
                }
                AssessedVerdicts(
                    shown, plan, isWaiting,
                    onReport = { name -> open(dataRepoUrl(if (name == null) Paths.report(shown.id) else repoReportPath(shown.id, name))) },
                    onShareHandoff = { share(context, "Verification prompt", shown.handoff) },
                    onApply = {
                        app.store.editSavedRepos(plan.edits)
                        handled("Applied ${plural(plan.matched.size, "verdict")}.")
                    },
                    onDiscard = { handled("Discarded ${plural(plan.matched.size, "verdict")}.") },
                    onClose = { openPanel = null },
                )
            }
            SavedPanel.AddRepo -> AddRepo(lookup != null, addError, readClipboard, { addError = null }, { name ->
                addError = null
                // In the app's scope: the repo is still added when the user leaves this screen during the lookup.
                val job = app.scope.launch(start = CoroutineStart.LAZY) {
                    val result = addRepo(app, state.token, name)
                    ensureActive() // a cancelled lookup can still end with an error, which must not show up in the next one
                    lookup = null
                    if (result.added) {
                        openPanel = null
                        filterName = null // so the new repo is in view whatever the filter and the search were
                        search.clearText()
                        notice = Notice(result.message)
                    } else addError = result.message
                }
                lookup = job // before it starts, so its own reset always comes after
                job.start()
            }) {
                lookup?.cancel()
                lookup = null
                openPanel = null
            }
        }
    }
}

@Composable
private fun LessonsTab(app: RepoDigestApp, state: AppState, pad: PaddingValues, onPicking: (Boolean) -> Unit, open: (String) -> Unit) {
    val context = LocalContext.current
    val d = state.data
    val listed = lessonProjects(d.lessonResults)
    // Another device can have spelled it differently.
    val project = d.lessonProject?.let { toProject(it, listed) }
    val all = lessonRows(d.lessons, d.lessonResults, project)
    // Another device can have removed it.
    val projects = listed.let { if (project == null || project in it) it else listOf(project) + it }
    val search = rememberTextFieldState()
    var openId by rememberSaveable { mutableStateOf<String?>(null) }
    var chosenFilter by rememberSaveable { mutableStateOf<LessonFilter?>(null) }
    var selected by rememberSaveable { mutableStateOf(listOf<String>()) }
    var notice by remember { mutableStateOf<Notice?>(null) }
    var pasting by rememberSaveable { mutableStateOf(false) }
    var adding by rememberSaveable { mutableStateOf(false) }
    var sharedReply by rememberSaveable { mutableStateOf<String?>(null) }
    val incoming by app.sharedText.collectAsStateWithLifecycle()
    LaunchedEffect(incoming) {
        val text = incoming?.takeIf(::isLessonReply) ?: return@LaunchedEffect
        app.sharedText.value = null
        sharedReply = text
        pasting = true
        notice = null
    }
    LaunchedEffect(all.isEmpty()) { app.receptionist.say(Lines.lessons(all.size, all.count { !it.tried })) }
    val ui = LessonsUi(all, project, projects, project != null && project !in triedProjects(d.lessonResults), chosenFilter, selected.toSet(), notice, search, openId)
    LaunchedEffect(ui.picked.isNotEmpty()) { onPicking(ui.picked.isNotEmpty()) }
    NoticeTimer(notice) { notice = null }
    LessonsScreen(
        ui,
        object : LessonsActions {
            override fun project(project: String?) {
                app.store.setLessonProject(project); notice = null
            }
            override fun removeProject() {
                project?.let { app.store.editLessonProject(it, false) }; notice = null
            }
            override fun addProject() {
                adding = true; notice = null
            }
            override fun filter(filter: LessonFilter?) {
                chosenFilter = filter; notice = null
            }
            override fun toggleOpen(id: String) {
                openId = id.takeIf { it != openId }
            }
            override fun toggle(id: String) {
                selected = if (id in selected) selected - id else selected + id; notice = null
            }
            override fun pick(ids: List<String>) {
                selected = (selected + ids).distinct(); notice = null
            }
            override fun clearPicks() {
                selected = emptyList()
            }
            override fun sharePrompt() = share(context, "Verification prompt", lessonPrompt(ui.picked, project))
            override fun copyPrompt() {
                copy(context, "Verification prompt", lessonPrompt(ui.picked, project))
                notice = Notice("Copied a prompt for ${plural(ui.picked.size, "lesson")}. Paste it into Claude Code in ${project?.let { projectLabel(it, projects) } ?: "your project"}.")
                selected = emptyList()
            }
            override fun paste() {
                sharedReply = null; pasting = true; notice = null
            }
            override fun openCode(source: LessonSource) = open("https://github.com/${source.repo}/tree/${source.commit}")
            override fun openReport(source: LessonSource) = open(dataRepoUrl(repoReportPath(source.runId, source.repo)))
            override fun result(id: String, project: String, result: LessonResult?) =
                app.store.editLessonOutcomes(listOf(LessonEdit(id, project, result?.let { LessonOutcome(it, "") })))
        },
        pad,
    )
    if (pasting) {
        PasteLessonResults(d.lessons, project, projects, sharedReply, { readClipboard(context) }, { edits, confirmed ->
            app.store.editLessonOutcomes(edits)
            // From one project to the other, so that the new results are on the screen.
            if (project != null && confirmed != null) app.store.setLessonProject(confirmed)
            pasting = false
            notice = Notice("Applied ${plural(edits.size, "result")}.")
        }) { pasting = false }
    }
    if (adding) AddProject(projects, { app.store.editLessonProject(it, true); adding = false }) { adding = false }
}

/** Takes a message away after a while. */
@Composable
private fun NoticeTimer(notice: Notice?, onGone: () -> Unit) {
    val accessibility = LocalAccessibilityManager.current
    LaunchedEffect(notice) {
        val undo = (notice ?: return@LaunchedEffect).undo != null
        val shown = if (undo) UNDO_MS else NOTICE_MS
        // Longer for a user who asked Android for more time to read or to act.
        delay(accessibility?.calculateRecommendedTimeoutMillis(shown, containsText = true, containsControls = undo) ?: shown)
        onGone()
    }
}

private fun readClipboard(context: Context): String? =
    context.getSystemService(ClipboardManager::class.java).primaryClip?.takeIf { it.itemCount > 0 }?.getItemAt(0)?.coerceToText(context)?.toString()

private fun copy(context: Context, label: String, text: String) =
    context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(label, text))

/** A file in the data repo, as GitHub shows it. */
private fun dataRepoUrl(path: String) = "https://github.com/${BuildConfig.DATA_REPO}/blob/main/$path"

private class AddResult(val added: Boolean, val message: String)

private suspend fun addRepo(app: RepoDigestApp, token: String?, name: String): AddResult = try {
    val repo = app.client(token ?: "").findPublicRepo(name)
    when {
        repo == null -> AddResult(false, "No public repo at $name.")
        app.store.addSavedRepo(repo) -> AddResult(true, "Added ${repo.nameWithOwner}.")
        else -> AddResult(false, "${repo.nameWithOwner} is already saved.")
    }
} catch (e: GitHubError) {
    AddResult(false, if (e.status == 403 || e.status == 429) "GitHub's rate limit is reached. Try again later." else "GitHub said no (HTTP ${e.status}). Try again.")
} catch (e: AccessError) {
    AddResult(false, "GitHub refused to look up $name.")
} catch (e: Exception) {
    if (e is kotlinx.coroutines.CancellationException) throw e
    android.util.Log.w("RepoDigest", "repo lookup failed for '$name'", e)
    AddResult(false, "Could not reach GitHub. Check your connection.")
}

private fun appTopics(app: RepoDigestApp, token: String?) = object : Topics {
    override suspend fun search(query: String): List<TopicHit> = app.client(token ?: "").searchTopics(query)
    override suspend fun exists(tag: String): Boolean = app.client(token ?: "").topicExists(tag)
    override fun cached(tag: String): Boolean? = app.topics.get(tag)
    override fun remember(tag: String, exists: Boolean) = app.topics.set(tag, exists)
}

private fun share(context: Context, title: String, text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    // This app takes shared text too, but its own is never a verdict table.
    val chooser = Intent.createChooser(send, title).putExtra(Intent.EXTRA_EXCLUDE_COMPONENTS, arrayOf(ComponentName(context, MainActivity::class.java)))
    context.startActivity(chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

private fun open(context: Context, url: String) {
    context.startActivity(Intent(Intent.ACTION_VIEW, url.toUri()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}
