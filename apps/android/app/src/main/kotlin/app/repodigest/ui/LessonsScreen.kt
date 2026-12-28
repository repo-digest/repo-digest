// FR-021l-n: the lessons of all assessments in one list. The user picks some, shares one prompt that verifies them in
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.ui.unit.dp
import app.repodigest.domain.LessonOutcome
import app.repodigest.domain.LessonResult
import app.repodigest.domain.LessonRow
import app.repodigest.domain.LessonSource
import app.repodigest.domain.LessonsFile
import app.repodigest.domain.matchesLesson
import app.repodigest.domain.parseLessonResults
import app.repodigest.domain.planLessonResults

/** All lessons, the ones without a result, or the ones with this result. */
data class LessonFilter(val result: LessonResult?) {
    val label get() = result?.label ?: "To verify"
    fun has(row: LessonRow) = row.outcome?.result == result
}

private val FILTERS = (listOf<LessonResult?>(null) + LessonResult.entries).map(::LessonFilter)

data class LessonsUi(
    val all: List<LessonRow>,
    val filter: LessonFilter? = null,
    val selected: Set<String> = emptySet(),
    val notice: Notice? = null,
    val searchField: TextFieldState = TextFieldState(),
    /** The lesson whose card is open. */
    val openId: String? = null,
) {
    val search = searchField.text.trim().toString()
    val found = all.filter { matchesLesson(it, search) }
    val rows = if (filter == null) found else found.filter(filter::has)

    /** Picks outlive the search and the filter, as in the saved list. */
    val picked = all.filter { it.lesson.id in selected }
}

interface LessonsActions {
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
    fun result(id: String, result: LessonResult?)
}

@Composable
fun LessonsScreen(ui: LessonsUi, actions: LessonsActions, contentPadding: PaddingValues) {
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = contentPadding, verticalArrangement = Arrangement.spacedBy(9.dp)) {
                item { Top(ui, actions) }
                items(ui.rows, key = { it.lesson.id }) { row ->
                    val id = row.lesson.id
                    Box(Modifier.padding(horizontal = 16.dp)) { LessonItem(row, id in ui.selected, id == ui.openId, actions) }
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
    SearchField(ui.searchField, "Search lessons", "Search lesson, use or repo")
    Spacer(Modifier.height(10.dp))
    Ribbons("Filter by result", (listOf<LessonFilter?>(null) + FILTERS).map { f ->
        Ribbon(f?.label ?: "All", if (f == null) ui.found.size else ui.found.count(f::has), ui.filter == f) { actions.filter(f) }
    })
    val toVerify = ui.rows.filter { it.outcome == null }
    if (toVerify.isNotEmpty()) {
        LedgerLine("${toVerify.size} to verify", if (toVerify.size > 3) "Select the top 3" else "Select them") {
            actions.pick(toVerify.take(3).map { it.lesson.id })
        }
    } else Spacer(Modifier.height(6.dp))
    if (ui.rows.isEmpty()) {
        WallMessage(
            if (ui.search.isNotEmpty()) "No lesson matches \"${ui.search}\"${ui.filter?.let { " in ${it.label}" }.orEmpty()}."
            else "No lessons in ${ui.filter?.label ?: "All"}.",
        )
    }
}

@Composable
private fun LessonItem(row: LessonRow, selected: Boolean, open: Boolean, actions: LessonsActions) {
    val id = row.lesson.id
    val ring = if (selected) Modifier.border(2.dp, Guild.gold400, RoundedCornerShape(6.dp)) else Modifier
    Parchment(Modifier.fillMaxWidth().then(ring), padding = PaddingValues(0.dp)) {
        // The checkbox lies over the summary's left margin, so the rest of the card is one button.
        Box {
            Summary(row, open) { actions.toggleOpen(id) }
            Checkbox(
                selected, { actions.toggle(id) }, Modifier.semantics { contentDescription = "Select $id" },
                colors = CheckboxDefaults.colors(checkedColor = Guild.crimson500, uncheckedColor = Guild.inkSoft, checkmarkColor = Guild.parch50),
            )
        }
        if (open) Details(row, actions)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Summary(row: LessonRow, open: Boolean, onToggle: () -> Unit) {
    Column(
        Modifier.fillMaxWidth()
            .clickable(onClickLabel = if (open) "Close" else "Open", role = Role.Button, onClick = onToggle)
            .semantics { stateDescription = if (open) "Expanded" else "Collapsed" }
            .padding(start = 48.dp, end = 14.dp, top = 12.dp, bottom = 9.dp),
    ) {
        Text(row.lesson.text, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold, color = Guild.ink)
        Text(row.repos.joinToString(", "), Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
        Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.Bottom) {
            FlowRow(
                Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(5.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                row.outcome?.let { ResultSeal(it.result) }
                Text(row.evidence.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
                Text("${row.lesson.effort.name} effort", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
                Text(row.lesson.id, style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
            }
            Icon(GuildIcons.Chevron, null, Modifier.size(22.dp).rotate(if (open) 180f else 0f), tint = Guild.inkSoft)
        }
    }
}

/** The opened card: why it has its result, where it comes from, and the result to set by hand. */
@Composable
private fun Details(row: LessonRow, actions: LessonsActions) {
    val lesson = row.lesson
    Column(Modifier.padding(start = 48.dp, end = 14.dp, bottom = 10.dp)) {
        HorizontalDivider(color = Guild.parchEdge)
        row.outcome?.reason?.takeIf { it.isNotEmpty() }?.let {
            Text(
                it, Modifier.padding(top = 10.dp).fillMaxWidth().background(Guild.gold300.copy(alpha = 0.3f), RoundedCornerShape(4.dp))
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
        ResultPicker(lesson.id, row.outcome?.result) { actions.result(lesson.id, it) }
    }
}

private fun LessonResult?.orNone() = this?.label ?: "Not verified"

@Composable
private fun ResultPicker(id: String, result: LessonResult?, onResult: (LessonResult?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(8.dp)
    Box {
        Row(
            Modifier.heightIn(min = 48.dp).background(Guild.parch50, shape).border(1.dp, Guild.inkSoft.copy(alpha = 0.45f), shape)
                .clickable(role = Role.DropdownList) { open = true }
                .semantics { contentDescription = "Result of $id"; stateDescription = result.orNone() }
                .padding(start = 12.dp, end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(result.orNone(), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
            Icon(GuildIcons.Chevron, null, Modifier.padding(start = 4.dp).size(16.dp), tint = Guild.inkSoft)
        }
        DropdownMenu(open, { open = false }, containerColor = Guild.parch50) {
            (listOf<LessonResult?>(null) + LessonResult.entries).forEach { r ->
                DropdownMenuItem({ Text(r.orNone(), color = Guild.ink, style = MaterialTheme.typography.bodyMedium) }, {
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
@Composable
fun PasteLessonResults(lessons: LessonsFile?, shared: String?, readClipboard: () -> String?, onApply: (Map<String, LessonOutcome>) -> Unit, onCancel: () -> Unit) {
    var text by rememberSaveable(shared) { mutableStateOf(shared.orEmpty()) }
    val plan = planLessonResults(parseLessonResults(text), lessons)
    val n = plan.matched.size
    GuildSheet("Paste results", onCancel, {
        GuildButton("Cancel", onCancel, Modifier.weight(1f).fillMaxHeight())
        GuildButton(
            if (n == 0) "Apply results" else "Apply ${plural(n, "result")}", { onApply(plan.matched.associate { it.id to it.outcome }) },
            Modifier.weight(1.4f).fillMaxHeight(), Tone.Gold, enabled = n > 0,
        )
    }) {
        Text(
            "Paste the reply of the verification. Its table (lesson, result, reason) sets the result of each lesson.",
            style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
        )
        LinkButton("Paste from clipboard", { readClipboard()?.let { text = it } })
        OutlinedTextField(
            text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 120.dp).semantics { contentDescription = "Verification reply" },
            placeholder = { Text("| lesson | result | reason |") }, textStyle = MaterialTheme.typography.bodySmall.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        if (text.isNotBlank() && n == 0 && plan.unknown.isEmpty()) {
            Hint("No results table found. Paste a table with lesson, result and reason columns.")
        }
        plan.matched.forEach { m ->
            HorizontalDivider(Modifier.padding(top = 10.dp), color = Guild.parchEdge.copy(alpha = 0.6f))
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(m.text, Modifier.weight(1f).padding(end = 10.dp), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = Guild.ink)
                ResultSeal(m.outcome.result)
            }
            if (m.outcome.reason.isNotEmpty()) Text(m.outcome.reason, Modifier.padding(top = 2.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
        }
        if (plan.unknown.isNotEmpty()) Hint("Not in your lessons: ${plan.unknown.joinToString(", ")}")
    }
}
