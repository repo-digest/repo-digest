// T040 + FR-021a–d: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark, a
// JSON export of the picked repos for evaluation in a chat, and the chat's verdicts pasted back in. FR-021f–g: an
// assessment without leaving the app, and sharing to and from the chat.
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TriStateCheckbox
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.selection.toggleable
import app.repodigest.domain.Status

/** A line under the toolbar saying what just happened, optionally with Undo. */
data class Notice(val text: String, val undo: (() -> Unit)? = null)

/** The sheet open under the header, if any. */
enum class SavedPanel { AddRepo, PasteVerdicts, Assess, Assessment }

data class SavedUi(
    val all: List<SavedRowUi>,
    val filter: Status?,
    val selected: Set<Long>,
    val notice: Notice?,
    val panel: SavedPanel?,
    val assessment: AssessmentStatus = AssessmentStatus.None,
    /** The clock for the progress bar. */
    val now: () -> java.time.Instant = java.time.Instant::now,
) {
    val rows: List<SavedRowUi> get() = if (filter == null) all else all.filter { it.entry.status.value == filter }
    val picked: List<SavedRowUi> get() = rows.filter { it.entry.repo.id in selected }
}

interface SavedActions {
    fun filter(status: Status?)
    fun toggle(id: Long)
    fun pick(ids: List<Long>)
    fun copy()
    fun share()
    fun openRun()
    fun dismissFailure()
    fun markReviewed()
    fun openPanel(panel: SavedPanel)
    fun open(row: SavedRowUi)
    fun note(row: SavedRowUi, note: String)
    fun status(row: SavedRowUi, status: Status)
    fun reviewed(row: SavedRowUi, reviewed: Boolean)
    fun remove(row: SavedRowUi)
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SavedScreen(ui: SavedUi, actions: SavedActions, contentPadding: PaddingValues, panel: @Composable (SavedPanel) -> Unit) {
    val rows = ui.rows
    val picked = ui.picked
    val allPicked = rows.isNotEmpty() && picked.size == rows.size
    LazyColumn(
        Modifier.fillMaxSize(), contentPadding = contentPadding,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        item {
            Column(Modifier.padding(horizontal = 16.dp)) {
                Spacer(Modifier.height(12.dp))
                ScreenHeader("Treasure ledger", "Saved") {
                    if (ui.panel == null) {
                        LinkButton("Add repo", { actions.openPanel(SavedPanel.AddRepo) }, color = Guild.gold300)
                        if (ui.all.isNotEmpty()) LinkButton("Paste verdicts", { actions.openPanel(SavedPanel.PasteVerdicts) }, color = Guild.gold300)
                    }
                }
                if (ui.panel != SavedPanel.Assessment) {
                    AssessmentLine(ui.assessment, ui.now, { actions.openPanel(SavedPanel.Assessment) }, actions::openRun, actions::dismissFailure)
                }
                ui.panel?.let {
                    Spacer(Modifier.height(8.dp))
                    panel(it)
                }
                if (ui.all.isEmpty()) {
                    WallMessage("Nothing saved yet. Swipe right on a card to save it, or add a repo by its URL.")
                    NoticeLine(ui.notice)
                    return@Column
                }
                Spacer(Modifier.height(10.dp))
                FlowRow(
                    Modifier.semantics { contentDescription = "Filter by status" },
                    horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    (listOf<Status?>(null) + Status.entries).forEach { s ->
                        val n = if (s == null) ui.all.size else ui.all.count { it.entry.status.value == s }
                        FilterChip(s?.label ?: "All", n, ui.filter == s) { actions.filter(s) }
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Row(
                        Modifier.weight(1f).heightIn(min = 48.dp).toggleable(
                            value = allPicked, enabled = rows.isNotEmpty(), role = Role.Checkbox,
                            onValueChange = { actions.pick(if (allPicked) emptyList() else rows.map { it.entry.repo.id }) },
                        ),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TriStateCheckbox(
                            when {
                                allPicked -> ToggleableState.On
                                picked.isNotEmpty() -> ToggleableState.Indeterminate
                                else -> ToggleableState.Off
                            },
                            null,
                            colors = CheckboxDefaults.colors(checkedColor = Guild.gold400, uncheckedColor = Guild.onWoodSoft, checkmarkColor = Guild.ink),
                        )
                        Text(if (picked.isNotEmpty()) "${picked.size} selected" else "Select all", color = Guild.onWood, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(start = 6.dp))
                    }
                    LinkButton(
                        "Select unreviewed", { actions.pick(rows.filter { !it.reviewed }.map { it.entry.repo.id }) },
                        color = Guild.gold300, enabled = rows.any { !it.reviewed },
                    )
                }
                ButtonRow {
                    GuildButton(
                        "Assess", { actions.openPanel(SavedPanel.Assess) }, Modifier.weight(1f).fillMaxHeight(), Tone.Gold,
                        enabled = picked.isNotEmpty() && ui.assessment !is AssessmentStatus.Running && ui.panel != SavedPanel.Assess,
                    )
                    GuildButton("Mark reviewed", actions::markReviewed, Modifier.weight(1f).fillMaxHeight(), enabled = picked.isNotEmpty() && !picked.all { it.reviewed })
                }
                Row {
                    LinkButton("Share JSON", actions::share, color = Guild.gold300, enabled = picked.isNotEmpty())
                    LinkButton("Copy JSON", actions::copy, color = Guild.gold300, enabled = picked.isNotEmpty())
                }
                NoticeLine(ui.notice)
                if (rows.isEmpty() && ui.filter != null) {
                    WallMessage("No repos are marked ${ui.filter.label.lowercase()}.")
                }
            }
        }
        items(rows, key = { it.entry.repo.id }) { row ->
            Column(Modifier.padding(horizontal = 16.dp)) {
                SavedItem(
                    row, row.entry.repo.id in ui.selected, { actions.toggle(row.entry.repo.id) }, { actions.open(row) },
                    { actions.note(row, it) }, { actions.status(row, it) }, { actions.reviewed(row, it) }, { actions.remove(row) },
                )
            }
        }
    }
}

@Composable
private fun FilterChip(label: String, n: Int, selected: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(50)
    Row(
        Modifier.heightIn(min = 40.dp)
            .background(if (selected) Guild.gold400 else Guild.wood800, shape)
            .border(1.dp, if (selected) Guild.gold200 else Guild.wood600, shape)
            .selectable(selected, role = Role.Tab, onClick = onClick)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, color = if (selected) Guild.ink else Guild.onWood, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
        Text(" $n", color = if (selected) Guild.inkSoft else Guild.onWoodSoft, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
fun NoticeLine(notice: Notice?, modifier: Modifier = Modifier) {
    Row(modifier.heightIn(min = 40.dp).semantics { liveRegion = LiveRegionMode.Polite }, verticalAlignment = Alignment.CenterVertically) {
        if (notice != null) {
            Text(notice.text, Modifier.weight(1f, fill = false), color = Guild.onWood, style = MaterialTheme.typography.bodyMedium)
            notice.undo?.let { LinkButton("Undo", it, color = Guild.gold300) }
        }
    }
}
