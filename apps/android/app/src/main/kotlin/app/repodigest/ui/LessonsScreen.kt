// FR-021l-o: the lessons of all assessments in one list, for one project or for all. The user picks some, shares one prompt that verifies them in
// Claude Code, and pastes or shares the results back.
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import app.repodigest.domain.EVERYWHERE
import app.repodigest.domain.LessonEdit
import app.repodigest.domain.LessonResult
import app.repodigest.domain.LessonRow
import app.repodigest.domain.LessonSource
import app.repodigest.domain.LessonsFile
import app.repodigest.domain.lessonResultProject
import app.repodigest.domain.matchesLesson
import app.repodigest.domain.parseLessonResults
import app.repodigest.domain.planLessonResults
import app.repodigest.domain.projectLabel
import app.repodigest.domain.toProject

/** One project has one result per lesson. All projects together can have several, so there the results are not tabs. */
enum class LessonFilter(val inProject: Boolean, val inAll: Boolean, private val result: LessonResult? = null) {
    Open(true, true),
    Proven(true, false, LessonResult.Proven),
    NotProven(true, false, LessonResult.NotProven),
    Already(true, false, LessonResult.Already),
    Rejected(true, false, LessonResult.Rejected),
    Tried(false, true),
    Mixed(false, true);

    fun label(project: String?) = when (this) {
        Open -> if (project == null) "Not tried" else "To verify"
        Tried -> "Tried"
        Mixed -> "Mixed results"
        else -> result!!.label
    }

    fun has(row: LessonRow) = when (this) {
        Open -> !row.tried
        Tried -> row.tried
        Mixed -> row.mixed
        else -> row.shown?.outcome?.result == result
    }
}

data class LessonsUi(
    val all: List<LessonRow>,
    /** The one that the rows are for. Null means all of them. */
    val project: String? = null,
    /** Every project in the switcher. */
    val projects: List<String> = emptyList(),
    /** The chosen project has no result, so nothing else keeps it in the list. */
    val removable: Boolean = false,
    val chosenFilter: LessonFilter? = null,
    val selected: Set<String> = emptySet(),
    val notice: Notice? = null,
    val searchField: TextFieldState = TextFieldState(),
    /** The lesson whose card is open. */
    val openId: String? = null,
) {
    val filters: List<LessonFilter> = LessonFilter.entries.filter { if (project == null) it.inAll else it.inProject }

    /** A tab that this view does not have shows all of its lessons. */
    val filter = chosenFilter?.takeIf { it in filters }
    val search = searchField.text.trim().toString()
    val found = all.filter { matchesLesson(it, search) }
    val rows = if (filter == null) found else found.filter(filter::has)

    /** Picks outlive the search and the filter, as in the saved list. */
    val picked = all.filter { it.lesson.id in selected }
}

interface LessonsActions {
    fun project(project: String?)
    fun addProject()
    fun removeProject()
    fun filter(filter: LessonFilter?)
    fun toggleOpen(id: String)
    fun toggle(id: String)
    fun pick(ids: List<String>)
    fun clearPicks()
    fun sharePrompt()
    fun copyPrompt()
    fun paste()
    fun openCode(source: LessonSource)
    fun openReport(source: LessonSource)
    fun result(id: String, project: String, result: LessonResult?)
}

@Composable
fun LessonsScreen(ui: LessonsUi, actions: LessonsActions, contentPadding: PaddingValues) {
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = contentPadding, verticalArrangement = Arrangement.spacedBy(9.dp)) {
                item { Top(ui, actions) }
                items(ui.rows, key = { it.lesson.id }) { row ->
                    val id = row.lesson.id
                    Box(Modifier.padding(horizontal = 16.dp)) { LessonItem(ui, row, id in ui.selected, id == ui.openId, actions) }
                }
            }
            NoticeSlip(ui.notice, Modifier.align(Alignment.BottomCenter))
        }
        if (ui.picked.isNotEmpty()) PickBar(ui, actions)
    }
}

@Composable
private fun Top(ui: LessonsUi, actions: LessonsActions) = Column(Modifier.padding(horizontal = 16.dp)) {
    Spacer(Modifier.height(8.dp))
    ScreenHeader("Field notes", "Lessons") {
        if (ui.all.isNotEmpty()) GuildButton("Paste results", actions::paste)
    }
    if (ui.all.isEmpty()) return@Column WallMessage("No lessons yet. Assess a saved repo, and what you can learn from it shows up here.")
    Spacer(Modifier.height(8.dp))
    ProjectSwitcher(ui, actions)
    Spacer(Modifier.height(10.dp))
    SearchField(ui.searchField, "Search lessons", "Search lesson, use or repo")
    Spacer(Modifier.height(10.dp))
    Ribbons("Filter by result", (listOf<LessonFilter?>(null) + ui.filters).map { f ->
        Ribbon(f?.label(ui.project) ?: "All", if (f == null) ui.found.size else ui.found.count(f::has), ui.filter == f) { actions.filter(f) }
    })
    val untried = ui.rows.filter { !it.tried }
    if (untried.isNotEmpty()) {
        LedgerLine("${untried.size} ${LessonFilter.Open.label(ui.project).lowercase()}", if (untried.size > 3) "Select the top 3" else "Select them") {
            actions.pick(untried.take(3).map { it.lesson.id })
        }
    } else Spacer(Modifier.height(6.dp))
    if (ui.rows.isEmpty()) {
        WallMessage(
            if (ui.search.isNotEmpty()) "No lesson matches \"${ui.search}\"${ui.filter?.let { " in ${it.label(ui.project)}" }.orEmpty()}."
            else "No lessons in ${ui.filter?.label(ui.project) ?: "All"}.",
        )
    }
}

private const val ALL_PROJECTS = "All projects"

@Composable
private fun ProjectSwitcher(ui: LessonsUi, actions: LessonsActions) {
    var open by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(6.dp)
    val chosen = ui.project ?: ALL_PROJECTS
    // The word is part of the button, so that a tap on it opens the menu too.
    Row(
        Modifier.clickable(role = Role.DropdownList) { open = true }.semantics { contentDescription = "Project"; stateDescription = chosen },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text("Project", Modifier.padding(end = 12.dp), color = Guild.onWoodSoft, style = MaterialTheme.typography.bodyMedium)
        Box(Modifier.weight(1f)) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).background(Guild.wood700, shape).border(1.dp, Guild.gold700, shape)
                    .padding(horizontal = 12.dp, vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(chosen, Modifier.weight(1f), color = Guild.onWood, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                Icon(GuildIcons.Chevron, null, Modifier.padding(start = 8.dp).size(18.dp), tint = Guild.onWoodSoft)
            }
            DropdownMenu(open, { open = false }, containerColor = Guild.parch50) {
                val item = @Composable { text: String, onClick: () -> Unit ->
                    DropdownMenuItem({ Text(text, color = Guild.ink, style = MaterialTheme.typography.bodyMedium) }, { open = false; onClick() })
                }
                item(ALL_PROJECTS) { actions.project(null) }
                ui.projects.forEach { item(it) { actions.project(it) } }
                HorizontalDivider(color = Guild.parchEdge)
                item("Add a project…", actions::addProject)
                if (ui.removable) item("Remove $chosen", actions::removeProject)
            }
        }
    }
}

/** FR-021o: add a project to the list, before it has a result. */
@Composable
fun AddProject(known: List<String>, onAdd: (String) -> Unit, onCancel: () -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val name = toProject(text, known)
    val submit = { name?.let(onAdd) ?: Unit }
    GuildSheet("Add a project", onCancel, {
        GuildButton("Cancel", onCancel, Modifier.weight(1f).fillMaxHeight())
        GuildButton("Add project", submit, Modifier.weight(1.4f).fillMaxHeight(), Tone.Gold, enabled = name != null)
    }) {
        Text("Its GitHub name, or its folder name if it is not on GitHub.", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
        ProjectField(text, submit) { text = it }
    }
}

@Composable
private fun ProjectField(text: String, onDone: () -> Unit = {}, onText: (String) -> Unit) = OutlinedTextField(
    text, onText, Modifier.fillMaxWidth().padding(top = 6.dp).semantics { contentDescription = "Project name" },
    placeholder = { Text("owner/name") }, singleLine = true,
    keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
    keyboardActions = KeyboardActions(onDone = { defaultKeyboardAction(ImeAction.Done); onDone() }),
    textStyle = MaterialTheme.typography.bodyLarge.copy(color = Guild.ink), colors = parchmentFieldColors(),
)

@Composable
private fun LessonItem(ui: LessonsUi, row: LessonRow, selected: Boolean, open: Boolean, actions: LessonsActions) {
    val id = row.lesson.id
    val ring = if (selected) Modifier.border(2.dp, Guild.gold400, RoundedCornerShape(6.dp)) else Modifier
    Parchment(Modifier.fillMaxWidth().then(ring), padding = PaddingValues(0.dp)) {
        // The checkbox lies over the summary's left margin, so the rest of the card is one button.
        Box {
            Summary(ui, row, open) { actions.toggleOpen(id) }
            Checkbox(
                selected, { actions.toggle(id) }, Modifier.semantics { contentDescription = "Select $id" },
                colors = CheckboxDefaults.colors(checkedColor = Guild.crimson500, uncheckedColor = Guild.inkSoft, checkmarkColor = Guild.parch50),
            )
        }
        if (open) Details(ui, row, actions)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Summary(ui: LessonsUi, row: LessonRow, open: Boolean, onToggle: () -> Unit) {
    Column(
        Modifier.fillMaxWidth()
            .clickable(onClickLabel = if (open) "Close" else "Open", role = Role.Button, onClick = onToggle)
            .semantics { stateDescription = if (open) "Expanded" else "Collapsed" }
            .padding(start = 48.dp, end = 14.dp, top = 12.dp, bottom = 9.dp),
    ) {
        Text(row.lesson.text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = Guild.ink)
        Text("From ${row.repos.joinToString(", ")}", Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
        if (ui.project == null && row.results.isNotEmpty()) {
            FlowRow(Modifier.padding(top = 5.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                row.results.forEach { (project, outcome) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            projectLabel(project, ui.projects), Modifier.weight(1f, fill = false).padding(end = 7.dp),
                            style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
                        )
                        ResultSeal(outcome.result)
                    }
                }
            }
        }
        Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.Bottom) {
            FlowRow(
                Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(5.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                row.shown?.let {
                    ResultSeal(it.outcome.result)
                    if (it.project == EVERYWHERE) Text("Everywhere", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
                }
                Text(row.evidence.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
                Text("${row.lesson.effort.name} effort", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
                Text(row.lesson.id, style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
            }
            Icon(GuildIcons.Chevron, null, Modifier.size(22.dp).rotate(if (open) 180f else 0f), tint = Guild.inkSoft)
        }
    }
}

/** The opened card: every result, which can be set by hand, and where the lesson comes from. */
@Composable
private fun Details(ui: LessonsUi, row: LessonRow, actions: LessonsActions) {
    val lesson = row.lesson
    Column(Modifier.padding(start = 48.dp, end = 14.dp, bottom = 10.dp)) {
        HorizontalDivider(color = Guild.parchEdge)
        // The chosen project, then every other one with a result, then all of them together.
        val names = (listOfNotNull(ui.project) + row.results.map { it.project }).distinct() - EVERYWHERE + EVERYWHERE
        val shared = row.results.any { it.project == EVERYWHERE }
        names.forEach { name ->
            val outcome = row.results.find { it.project == name }?.outcome
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    projectLabel(name, ui.projects), Modifier.weight(1f).padding(end = 10.dp),
                    style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink,
                )
                val where = if (name == EVERYWHERE) "everywhere" else "in $name"
                ResultPicker("Result of ${lesson.id} $where", outcome?.result, if (shared && name != EVERYWHERE) "Same as everywhere" else "Not verified") {
                    actions.result(lesson.id, name, it)
                }
            }
            if (!outcome?.reason.isNullOrEmpty()) Text(
                outcome.reason, Modifier.padding(top = 6.dp).fillMaxWidth().background(Guild.gold300.copy(alpha = 0.3f), RoundedCornerShape(4.dp))
                    .padding(horizontal = 10.dp, vertical = 6.dp),
                style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
            )
        }
        Text("Possible use: ${lesson.use}", Modifier.padding(vertical = 10.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
        lesson.sources.forEach { s ->
            HorizontalDivider(color = Guild.parchEdge.copy(alpha = 0.6f))
            Text(s.repo, Modifier.padding(top = 8.dp), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
            Text("${s.evidence.name}: ${s.detail}", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
            Row(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                InkLink("Code", { actions.openCode(s) }, "Code of ${s.repo} that was read")
                InkLink("Assessment", { actions.openReport(s) }, "Assessment of ${s.repo}")
            }
        }
    }
}

@Composable
private fun ResultPicker(label: String, result: LessonResult?, none: String, onResult: (LessonResult?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(8.dp)
    Box {
        Row(
            Modifier.widthIn(min = 176.dp).heightIn(min = 48.dp).background(Guild.parch50, shape).border(1.dp, Guild.inkSoft.copy(alpha = 0.45f), shape)
                .clickable(role = Role.DropdownList) { open = true }
                .semantics { contentDescription = label; stateDescription = result?.label ?: none }
                .padding(start = 12.dp, end = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(result?.label ?: none, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
            Icon(GuildIcons.Chevron, null, Modifier.padding(start = 4.dp).size(16.dp), tint = Guild.inkSoft)
        }
        DropdownMenu(open, { open = false }, containerColor = Guild.parch50) {
            (listOf<LessonResult?>(null) + LessonResult.entries).forEach { r ->
                DropdownMenuItem({ Text(r?.label ?: none, color = Guild.ink, style = MaterialTheme.typography.bodyMedium) }, {
                    // Choosing the same result again must not clear its reason.
                    if (r != result) onResult(r)
                    open = false
                })
            }
        }
    }
}

/** What can be done with the picked lessons. It takes the receptionist's place. */
@Composable
private fun PickBar(ui: LessonsUi, actions: LessonsActions) {
    val hidden = ui.picked.count { it !in ui.rows }
    Column(Modifier.fillMaxWidth().background(Guild.wood800)) {
        HorizontalDivider(thickness = 2.dp, color = Guild.gold600)
        Row(Modifier.padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            GuildIconButton(GuildIcons.Close, "Clear selection", actions::clearPicks)
            Text(
                "${ui.picked.size} picked" + if (hidden > 0) ", $hidden not shown" else "",
                Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                color = Guild.onWood, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold,
            )
            GuildMenu("More for the picked lessons", listOf("Select all shown" to { actions.pick(ui.rows.map { it.lesson.id }) }))
        }
        Row(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 10.dp)) {
            ButtonRow {
                GuildButton("Copy prompt", actions::copyPrompt, Modifier.weight(1f).fillMaxHeight())
                GuildButton("Share prompt", actions::sharePrompt, Modifier.weight(1f).fillMaxHeight(), Tone.Gold)
            }
        }
    }
}

/** FR-021n: paste the results table of a verification, look at what it matched, then apply it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PasteLessonResults(
    lessons: LessonsFile?,
    /** The project that the screen shows, or null for all of them. */
    chosen: String?,
    projects: List<String>,
    shared: String?,
    readClipboard: () -> String?,
    /** With the project that the user confirmed, if the table needed one. */
    onApply: (List<LessonEdit>, String?) -> Unit,
    onCancel: () -> Unit,
) {
    var text by rememberSaveable(shared) { mutableStateOf(shared.orEmpty()) }
    // Null until the user changes the name that the table or the screen gives.
    var typed by rememberSaveable(shared) { mutableStateOf<String?>(null) }
    val results = parseLessonResults(text)
    val name = typed ?: lessonResultProject(results, projects) ?: chosen.orEmpty()
    val project = toProject(name, projects)
    val plan = planLessonResults(results, lessons, projects, project)
    val n = plan.matched.size
    val edits = plan.matched.mapNotNull { m -> m.project?.let { LessonEdit(m.id, it, m.outcome) } }
    GuildSheet("Paste results", onCancel, {
        GuildButton("Cancel", onCancel, Modifier.weight(1f).fillMaxHeight())
        GuildButton(
            if (n == 0) "Apply results" else "Apply ${plural(n, "result")}", { onApply(edits, project.takeIf { plan.asks }) },
            Modifier.weight(1.4f).fillMaxHeight(), Tone.Gold, enabled = n > 0 && edits.size == n,
        )
    }) {
        Text(
            "Paste the reply of the verification. Its table (lesson, project, result, reason) sets the result of each lesson.",
            style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
        )
        // A corrected name belongs to the table that it corrected.
        val edit = { next: String ->
            if (lessonResultProject(parseLessonResults(next), projects) != lessonResultProject(results, projects)) typed = null
            text = next
        }
        LinkButton("Paste from clipboard", { readClipboard()?.let(edit) })
        OutlinedTextField(
            text, edit, Modifier.fillMaxWidth().heightIn(min = 120.dp).semantics { contentDescription = "Verification reply" },
            placeholder = { Text("| lesson | project | result | reason |") }, textStyle = MaterialTheme.typography.bodySmall.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        if (text.isNotBlank() && n == 0 && plan.unknown.isEmpty()) {
            Hint("No results table found. Paste a table with lesson, result and reason columns.")
        }
        if (plan.asks) {
            Text("Project", Modifier.padding(top = 10.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
            ProjectField(name) { typed = it }
            if (project == null) Hint("Name the project that these results are for.")
            else if (project !in projects) Hint("This project is new. Correct the name here if it is wrong.")
            if (project !in projects && projects.isNotEmpty()) Hint("Or choose one that you used before:")
            if (project !in projects) FlowRow(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
                projects.forEach { InkLink(it, { typed = it }, "Use $it") }
            }
        }
        // Two new projects can share the part of their name after the owner.
        val names = (projects + plan.matched.mapNotNull { it.project }).distinct() - EVERYWHERE
        val added = names - projects.toSet()
        if (!plan.asks && added.isNotEmpty()) Hint("New: ${added.joinToString(", ")}. If a name is wrong, correct it in the table above.")
        plan.matched.forEach { m ->
            HorizontalDivider(Modifier.padding(top = 10.dp), color = Guild.parchEdge.copy(alpha = 0.6f))
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(m.text, Modifier.weight(1f).padding(end = 10.dp), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = Guild.ink)
                ResultSeal(m.outcome.result)
            }
            m.project?.takeIf { !plan.asks || it != project }?.let {
                Text(projectLabel(it, names), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
            }
            if (m.outcome.reason.isNotEmpty()) Text(m.outcome.reason, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
        }
        if (plan.unknown.isNotEmpty()) Hint("Not in your lessons: ${plan.unknown.joinToString(", ")}")
    }
}
