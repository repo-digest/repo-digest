package app.repodigest

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.test.junit4.v2.createComposeRule
import app.repodigest.domain.Effort
import app.repodigest.domain.Evidence
import app.repodigest.domain.Lesson
import app.repodigest.domain.LessonOutcome
import app.repodigest.domain.LessonOutcomesFile
import app.repodigest.domain.LessonResult
import app.repodigest.domain.LessonSource
import app.repodigest.domain.LessonsFile
import app.repodigest.domain.lessonRows
import app.repodigest.ui.LessonFilter
import app.repodigest.ui.LessonsActions
import app.repodigest.ui.LessonsScreen
import app.repodigest.ui.LessonsUi
import app.repodigest.ui.PasteLessonResults
import app.repodigest.data.TopicHit
import app.repodigest.domain.AssessedRepo
import app.repodigest.domain.AssessmentRun
import app.repodigest.domain.AssessmentStage
import app.repodigest.domain.StageName
import app.repodigest.domain.Card
import app.repodigest.domain.DigestFile
import app.repodigest.domain.Lww
import app.repodigest.domain.Mood
import app.repodigest.domain.Origin
import app.repodigest.domain.Repository
import app.repodigest.domain.Rules
import app.repodigest.domain.SavedEntry
import app.repodigest.domain.SavedFile
import app.repodigest.domain.Sighting
import app.repodigest.domain.Signal
import app.repodigest.domain.SignalKind
import app.repodigest.domain.Source
import app.repodigest.domain.StarGain
import app.repodigest.domain.StarTrend
import app.repodigest.domain.Status
import app.repodigest.domain.SwipesFile
import app.repodigest.domain.Verdict
import app.repodigest.domain.board
import app.repodigest.domain.plan
import app.repodigest.receptionist.AvatarStatus
import app.repodigest.receptionist.ReceptionistDock
import app.repodigest.receptionist.SpokenLine
import app.repodigest.ui.AddProject
import app.repodigest.ui.AddRepo
import app.repodigest.ui.AssessedVerdicts
import app.repodigest.ui.AssessmentStatus
import app.repodigest.ui.GuildTheme
import app.repodigest.ui.LastSwipe
import app.repodigest.ui.Notice
import app.repodigest.ui.PasteVerdicts
import app.repodigest.ui.SavedActions
import app.repodigest.ui.SavedPanel
import app.repodigest.ui.SavedRowUi
import app.repodigest.ui.SavedScreen
import app.repodigest.ui.SavedUi
import app.repodigest.ui.StartAssessment
import app.repodigest.ui.TagsScreen
import app.repodigest.ui.TodayScreen
import app.repodigest.ui.TokenStep
import app.repodigest.ui.Topics
import app.repodigest.ui.woodWall
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.RoborazziOptions
import com.github.takahirom.roborazzi.captureScreenRoboImage
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Golden screenshots of every screen, at normal and 200% text. Record with `gradlew recordRoborazziDebug`;
 * `gradlew verifyRoborazziDebug` fails on any visual change.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w411dp-h891dp-xxhdpi", application = android.app.Application::class)
class ScreenshotTest {
    @get:Rule
    val compose = createComposeRule()

    private val at = "2026-12-15T00:00:00.000Z"

    private fun repo(id: Long, name: String, stars: Long = 1200, description: String? = "Does useful things, quickly and well.") =
        Repository(id, "R$id", name, description, "TypeScript", listOf("react"), emptyList(), false, stars)

    private fun card(id: Long, name: String, tags: List<String>, gain: Long?, wildcard: Boolean = false) = Card(
        repo(id, name), "A long-running summary of what $name does, so it wraps over a couple of lines on a phone.",
        listOf(Sighting(Source.GithubTrending, Signal(SignalKind.Rank, JsonPrimitive(3))), Sighting(Source.HackerNews, Signal(SignalKind.Points, JsonPrimitive(210)))),
        gain?.let { StarGain(it, 7) }, tags, wildcard, 1.0,
    )

    private val digest = DigestFile(
        date = "2026-12-15", generatedAt = at,
        cards = listOf(card(1, "vercel/next.js", listOf("react", "typescript", "nextjs"), 3400), card(2, "wild/card", emptyList(), 900, wildcard = true)),
        extraCards = listOf(card(3, "more/one", listOf("react"), 10)),
        failedSources = listOf(Source.Trendshift),
    )

    private val topics = object : Topics {
        override suspend fun search(query: String) = listOf(TopicHit("react", "A JavaScript library for building user interfaces."))
        override suspend fun exists(tag: String) = tag != "reactt"
        override fun cached(tag: String): Boolean? = tag != "reactt"
        override fun remember(tag: String, exists: Boolean) = Unit
    }

    private fun saved(id: Long, name: String, stars: Long, perDay: Long?, note: String = "", status: Status = Status.ToTry, reviewed: Boolean = false, archived: Boolean = false) =
        SavedRowUi(
            SavedEntry(repo(id, name, stars).copy(isArchived = archived), at, Origin.Digest, Lww(note, at), Lww(status, at), Lww(false, at), Lww(reviewed, at)),
            StarTrend(stars, perDay), reviewed, unavailable = false,
        )

    private val savedRows = listOf(
        saved(1, "facebook/react", 230_000, 120, note = "Verdict: Adopt - the default choice", status = Status.Using).copy(assessed = true),
        saved(2, "acme/a-rather-long-repository-name-that-wraps", 5_400, -3, archived = true),
        saved(3, "acme/old", 90, null, reviewed = true, status = Status.Dropped),
    )

    private val noActions = object : SavedActions {
        override fun filter(status: Status?) = Unit
        override fun toggleOpen(id: Long) = Unit
        override fun clearPicks() = Unit
        override fun openReport(row: SavedRowUi) = Unit
        override fun toggle(id: Long) = Unit
        override fun pick(ids: List<Long>) = Unit
        override fun copy() = Unit
        override fun share() = Unit
        override fun openRun() = Unit
        override fun dismissFailure() = Unit
        override fun markReviewed() = Unit
        override fun openPanel(panel: SavedPanel) = Unit
        override fun open(row: SavedRowUi) = Unit
        override fun note(row: SavedRowUi, note: String) = Unit
        override fun status(row: SavedRowUi, status: Status) = Unit
        override fun reviewed(row: SavedRowUi, reviewed: Boolean) = Unit
        override fun remove(row: SavedRowUi) = Unit
    }

    @OptIn(ExperimentalRoborazziApi::class)
    private fun snap(name: String, fontScale: Float = 1f, content: @Composable () -> Unit) {
        RuntimeEnvironment.setFontScale(fontScale) // the system's own setting, so that it reaches the sheets too
        compose.setContent { GuildTheme { Box(Modifier.fillMaxSize().woodWall()) { content() } } }
        // The whole screen, because a sheet is a window of its own.
        captureScreenRoboImage("src/test/screenshots/$name.png", roborazziOptions = OPTIONS)
    }

    @Composable
    private fun TodayContent() = TodayScreen(digest, board(digest, SwipesFile(), 0), true, LastSwipe(9, true), PaddingValues(), { _, _ -> }, {}, {}, {})

    @Test
    fun today() = snap("today") { TodayContent() }

    @Test
    fun todayLargestText() = snap("today_font200", fontScale = 2f) { TodayContent() }

    @Test
    fun boardClear() {
        val cleared = SwipesFile(swipes = digest.cards.associate { it.repo.id.toString() to app.repodigest.domain.SwipeEntry(app.repodigest.domain.SwipeAction.Skip, at, emptyList(), 0) })
        snap("board_clear") { TodayScreen(digest, board(digest, cleared, 0), false, null, PaddingValues(), { _, _ -> }, {}, {}, {}) }
    }

    @Test
    fun saved() = snap("saved") {
        SavedScreen(SavedUi(savedRows, null, emptySet(), Notice("Removed acme/thing.") {}, panel = null, openId = 1L), noActions, PaddingValues()) {}
    }

    @Test
    fun savedSearchAndPicks() = snap("saved_search") {
        SavedScreen(SavedUi(savedRows, null, setOf(1L, 2L), null, panel = null, searchField = TextFieldState("long")), noActions, PaddingValues()) {}
    }

    @Test
    fun savedLargestText() = snap("saved_font200", fontScale = 2f) {
        SavedScreen(SavedUi(savedRows, null, setOf(2L), null, panel = null, openId = 1L), noActions, PaddingValues()) {}
    }

    @Test
    fun pasteVerdicts() = snap("paste_verdicts") {
        val file = SavedFile(saved = savedRows.associate { it.entry.repo.id.toString() to it.entry })
        SavedScreen(SavedUi(savedRows, null, emptySet(), null, SavedPanel.PasteVerdicts), noActions, PaddingValues()) {
            PasteVerdicts(file, null, { null }, { _, _ -> }) {}
        }
    }

    private fun assessment(name: String, status: AssessmentStatus, panel: SavedPanel?, fontScale: Float = 1f, content: @Composable () -> Unit = {}) =
        snap(name, fontScale) {
            SavedScreen(SavedUi(savedRows, null, setOf(1L, 2L), null, panel, status, hasAssessment = true) { java.time.Instant.parse("2026-12-15T01:01:00Z") }, noActions, PaddingValues()) { content() }
        }

    private val run = AssessmentRun(
        "77", at, Rules.Work, "Verify",
        listOf(
            AssessedRepo("facebook/react", "c1", Verdict.Adopt, "The default choice, with years of releases behind it"),
            AssessedRepo("acme/a-rather-long-repository-name-that-wraps", "c2", Verdict.Skip, "Archived, and its last release breaks on Node 24"),
            AssessedRepo("acme/gone", "c3", Verdict.Watch, "Removed from the list since"),
        ),
    )

    @Composable
    private fun Verdicts(waiting: Boolean) =
        AssessedVerdicts(run, run.plan(SavedFile(saved = savedRows.associate { it.entry.repo.id.toString() to it.entry })), waiting, {}, {}, {}, {}, {})

    @Test
    fun assessStart() = assessment("assess_start", AssessmentStatus.Handled, SavedPanel.Assess) {
        StartAssessment(2, emptyList(), Rules.Personal, busy = false, error = null, {}, {}) {}
    }

    @Test
    fun assessTooMany() = assessment("assess_too_many", AssessmentStatus.Failed, SavedPanel.Assess) {
        StartAssessment(12, emptyList(), Rules.Work, busy = false, error = null, {}, {}) {}
    }

    @Test
    fun assessRunning() = assessment("assess_running", AssessmentStatus.Running(2, AssessmentStage(StageName.Reading, "2026-12-15T01:00:00Z")), null)

    @Test
    fun assessReady() = assessment("assess_ready", AssessmentStatus.Ready(2), null)

    @Test
    fun assessVerdicts() = assessment("assess_verdicts", AssessmentStatus.Ready(2), SavedPanel.Assessment) { Verdicts(waiting = true) }

    @Test
    fun assessVerdictsLargestText() =
        assessment("assess_verdicts_font200", AssessmentStatus.Ready(2), SavedPanel.Assessment, fontScale = 2f) { Verdicts(waiting = true) }

    @Test
    fun addRepoToAnEmptyList() = snap("add_repo") {
        SavedScreen(SavedUi(emptyList(), null, emptySet(), null, SavedPanel.AddRepo), noActions, PaddingValues()) {
            AddRepo(busy = false, error = "No public repo at acme/nope.", { null }, {}, {}) {}
        }
    }

    private val lessons = LessonsFile(
        nextId = 4,
        lessons = listOf(
            Lesson(
                "L1", "Judge a tool by its total cost, and not by the number that its own page puts first.", "Any tool trial", Effort.Low,
                listOf(
                    LessonSource("77", "facebook/react", "c1", Evidence.Observed, "README.md:12"),
                    LessonSource("78", "acme/a-rather-long-repository-name-that-wraps", "c2", Evidence.Measured, "bench/RESULTS.md, 15% higher cost"),
                ),
            ),
            Lesson("L2", "Pin every version.", "Release scripts", Effort.Medium, listOf(LessonSource("77", "facebook/react", "c1", Evidence.Claimed, "issue #4"))),
            Lesson("L3", "Name a stop condition.", "Skills", Effort.High, listOf(LessonSource("77", "facebook/react", "c1", Evidence.Observed, "SKILL.md"))),
        ),
    )
    private val longProject = "acme/a-rather-long-project-name-that-wraps"
    private val lessonProjects = listOf(longProject, "acme/rocket")
    private val lessonOutcomes = LessonOutcomesFile(
        outcomes = mapOf(
            "L1" to mapOf(
                "acme/rocket" to Lww(LessonOutcome(LessonResult.Already, "The trial skill compares total cost"), at),
                longProject to Lww(LessonOutcome(LessonResult.NotProven, ""), at),
            ),
            "L2" to mapOf("*" to Lww(LessonOutcome(LessonResult.Rejected, "The source does not support it"), at)),
        ),
    )

    private fun lessonsUi(project: String?, openId: String? = "L1") =
        LessonsUi(lessonRows(lessons, lessonOutcomes, project), project, lessonProjects, selected = setOf("L3"), openId = openId)

    private val noLessonActions = object : LessonsActions {
        override fun project(project: String?) = Unit
        override fun addProject() = Unit
        override fun removeProject() = Unit
        override fun filter(filter: LessonFilter?) = Unit
        override fun toggleOpen(id: String) = Unit
        override fun toggle(id: String) = Unit
        override fun pick(ids: List<String>) = Unit
        override fun clearPicks() = Unit
        override fun sharePrompt() = Unit
        override fun copyPrompt() = Unit
        override fun paste() = Unit
        override fun openCode(source: LessonSource) = Unit
        override fun openReport(source: LessonSource) = Unit
        override fun result(id: String, project: String, result: LessonResult?) = Unit
    }

    @Test
    fun lessons() = snap("lessons") { LessonsScreen(lessonsUi("acme/rocket"), noLessonActions, PaddingValues()) }

    @Test
    fun lessonsOfAllProjects() = snap("lessons_all_projects") { LessonsScreen(lessonsUi(null, openId = null), noLessonActions, PaddingValues()) }

    @Test
    fun addProject() = snap("add_project") {
        LessonsScreen(lessonsUi(null, openId = null), noLessonActions, PaddingValues())
        AddProject(lessonProjects, {}) {}
    }

    @Test
    fun lessonsLargestText() =
        snap("lessons_font200", fontScale = 2f) { LessonsScreen(lessonsUi("acme/rocket"), noLessonActions, PaddingValues()) }

    @Test
    fun noLessons() = snap("lessons_empty") { LessonsScreen(LessonsUi(emptyList()), noLessonActions, PaddingValues()) }

    @Test
    fun pasteLessonResults() = snap("paste_results") {
        val reply = "| lesson | project | result | reason |\n| L1 | acme/drill | Already do this | The trial skill compares total cost |\n" +
            "| L2 | Everywhere | Not proven | Needs a month of releases |\n| L9 | acme/drill | Proven | - |"
        LessonsScreen(lessonsUi(null, openId = null), noLessonActions, PaddingValues())
        PasteLessonResults(lessons, null, lessonProjects, reply, { null }, { _, _ -> }) {}
    }

    @Test
    fun tags() = snap("tags") {
        TagsScreen(listOf("kotlin", "react", "reactt", "nest*"), topics, AvatarStatus.Failed("This build doesn't include the Live2D runtime."), PaddingValues(), {}, {}) {}
    }

    @Test
    fun setupToken() = snap("setup_token") {
        TokenStep("repo-digest/repo-digest-data", accessExpired = true, busy = false, error = "That token was rejected. Check it and try again.", PaddingValues()) {}
    }

    @Test
    fun receptionist() = snap("receptionist") {
        Column {
            Box(Modifier.weight(1f))
            ReceptionistDock(
                SpokenLine(3, "Oh! The next posting is S-rank. The whole hall has been whispering about it!", Mood.Surprised),
                minimized = false, AvatarStatus.Checking, animate = false, {}, {}, {},
            )
        }
    }

    private companion object {
        // Goldens are recorded on Windows and verified on Linux CI: all fonts are bundled, but anti-aliasing can
        // differ by a few pixels. Anything visible (a moved or recoloured element) is far above 0.5%.
        val OPTIONS = RoborazziOptions(compareOptions = RoborazziOptions.CompareOptions(changeThreshold = 0.005f))
    }
}
