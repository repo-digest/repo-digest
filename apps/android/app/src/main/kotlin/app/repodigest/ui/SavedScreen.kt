// T040 + FR-021a–d: saved repos by stars (reviewed ones last) with their daily trend, a reviewed mark, a
// JSON export of the picked repos for evaluation in a chat, and the chat's verdicts pasted back in. FR-021f–g: an
// assessment without leaving the app, and sharing to and from the chat. FR-021j-k: a search narrows the list, and actions
// show only when they can be used: a bar for the picked repos, and the rest in an opened card.
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.repodigest.domain.Status
import app.repodigest.domain.matchesSearch

/** What just happened, on a slip over the end of the list, optionally with Undo. */
data class Notice(val text: String, val undo: (() -> Unit)? = null)

/** The sheet that is open, if any. */
enum class SavedPanel { AddRepo, PasteVerdicts, Assess, Assessment }

data class SavedUi(
    val all: List<SavedRowUi>,
    val filter: Status?,
    val selected: Set<Long>,
    val notice: Notice?,
    val panel: SavedPanel?,
    val assessment: AssessmentStatus = AssessmentStatus.None,
    /** There is a finished run to open. */
    val hasAssessment: Boolean = false,
    val searchField: TextFieldState = TextFieldState(),
    /** The repo whose card is open. */
    val openId: Long? = null,
    /** The clock for the progress bar. */
    val now: () -> java.time.Instant = java.time.Instant::now,
) {
    val search = searchField.text.trim().toString()
    val found = all.filter { matchesSearch(it.entry, search) }
    val rows = if (filter == null) found else found.filter { it.entry.status.value == filter }

    /** Picks outlive the search and the filter, so that repos from several searches can be picked together. */
    val picked = all.filter { it.entry.repo.id in selected }
}

interface SavedActions {
    fun filter(status: Status?)
    fun toggleOpen(id: Long)
    fun clearPicks()
    fun openReport(row: SavedRowUi)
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

@Composable
fun SavedScreen(ui: SavedUi, actions: SavedActions, contentPadding: PaddingValues, panel: @Composable (SavedPanel) -> Unit) {
    val rows = ui.rows
    Column(Modifier.fillMaxSize()) {
        Box(Modifier.weight(1f)) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = contentPadding, verticalArrangement = Arrangement.spacedBy(9.dp)) {
                item { Top(ui, actions) }
                items(rows, key = { it.entry.repo.id }) { row ->
                    val id = row.entry.repo.id
                    Box(Modifier.padding(horizontal = 16.dp)) { SavedItem(row, id in ui.selected, id == ui.openId, actions) }
                }
            }
            NoticeSlip(ui.notice, Modifier.align(Alignment.BottomCenter))
        }
        if (ui.picked.isNotEmpty()) PickBar(ui, actions)
    }
    ui.panel?.let { panel(it) }
}

@Composable
private fun Top(ui: SavedUi, actions: SavedActions) = Column(Modifier.padding(horizontal = 16.dp)) {
    Spacer(Modifier.height(8.dp))
    ScreenHeader("Treasure ledger", "Saved") {
        GuildButton("Add repo", { actions.openPanel(SavedPanel.AddRepo) })
        GuildMenu(
            "More actions",
            listOfNotNull(
                ("Paste verdicts" to { actions.openPanel(SavedPanel.PasteVerdicts) }).takeIf { ui.all.isNotEmpty() },
                ("Last assessment" to { actions.openPanel(SavedPanel.Assessment) }).takeIf { ui.hasAssessment },
            ),
        )
    }
    val line = @Composable { otherwise: @Composable () -> Unit ->
        AssessmentLine(ui.assessment, ui.now, { actions.openPanel(SavedPanel.Assessment) }, actions::openRun, actions::dismissFailure, otherwise)
    }
    if (ui.all.isEmpty()) {
        line {}
        return@Column WallMessage("Nothing saved yet. Swipe right on a card to save it, or add a repo by its URL.")
    }
    Spacer(Modifier.height(8.dp))
    SearchField(ui.searchField, "Search saved repos", "Search name, description or note")
    Spacer(Modifier.height(10.dp))
    Ribbons("Filter by status", (listOf<Status?>(null) + Status.entries).map { s ->
        Ribbon(s?.label ?: "All", if (s == null) ui.found.size else ui.found.count { it.entry.status.value == s }, ui.filter == s) { actions.filter(s) }
    })
    line {
        val toReview = ui.rows.filter { !it.reviewed }
        if (toReview.isNotEmpty()) {
            LedgerLine("${toReview.size} unreviewed", "Select unreviewed") { actions.pick(toReview.map { it.entry.repo.id }) }
        } else if (ui.rows.isNotEmpty()) LedgerLine("All reviewed")
    }
    if (ui.rows.isEmpty()) {
        WallMessage(
            if (ui.search.isNotEmpty()) "No saved repo matches \"${ui.search}\"${ui.filter?.let { " in ${it.label}" }.orEmpty()}."
            else "No repos are marked ${ui.filter?.label?.lowercase()}.",
        )
    }
}

@Composable
fun SearchField(state: TextFieldState, label: String, placeholder: String) {
    val focus = LocalFocusManager.current
    BasicTextField(
        state, Modifier.fillMaxWidth().semantics { contentDescription = label },
        lineLimits = TextFieldLineLimits.SingleLine, textStyle = MaterialTheme.typography.bodyMedium.copy(color = Guild.onWood), cursorBrush = SolidColor(Guild.gold300),
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Search),
        onKeyboardAction = { focus.clearFocus() },
        decorator = { field ->
            val shape = RoundedCornerShape(6.dp)
            Row(
                Modifier.heightIn(min = 48.dp).background(Color.Black.copy(alpha = 0.35f), shape).border(1.dp, Guild.wood600, shape).padding(start = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(GuildIcons.Search, null, Modifier.size(20.dp), tint = Guild.onWoodSoft)
                Box(Modifier.weight(1f).padding(horizontal = 9.dp)) {
                    if (state.text.isEmpty()) {
                        Text(placeholder, color = Guild.onWoodSoft, style = MaterialTheme.typography.bodyMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    field()
                }
                if (state.text.isNotEmpty()) GuildIconButton(GuildIcons.Close, "Clear search") { state.clearText() }
            }
        },
    )
}

private val RibbonShape = GenericShape { size, _ ->
    lineTo(size.width, 0f)
    lineTo(size.width, size.height)
    lineTo(size.width / 2, size.height - size.width.coerceAtMost(size.height) * 0.14f)
    lineTo(0f, size.height)
    close()
}

data class Ribbon(val text: String, val count: Int, val chosen: Boolean, val onClick: () -> Unit)

/** Bookmarks hanging out of the ledger. The chosen one hangs lower. A narrow screen scrolls the row. */
@Composable
fun Ribbons(label: String, ribbons: List<Ribbon>) {
    HorizontalDivider(thickness = 2.dp, color = Guild.gold700)
    Row(
        Modifier.semantics { contentDescription = label }.horizontalScroll(rememberScrollState()).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        ribbons.forEach { (text, count, chosen, onClick) ->
            Row(
                Modifier.heightIn(min = if (chosen) 54.dp else 48.dp).background(if (chosen) Guild.gold400 else Guild.wood700, RibbonShape)
                    .selectable(chosen, role = Role.Tab, onClick = onClick)
                    .padding(start = 10.dp, end = 10.dp, top = 6.dp, bottom = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text, color = if (chosen) Guild.ink else Guild.onWood, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                Text(" $count", color = if (chosen) Guild.ink else Guild.onWoodSoft, style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

/** What can be done with the picked repos. It takes the receptionist's place. */
@Composable
private fun PickBar(ui: SavedUi, actions: SavedActions) {
    val picked = ui.picked
    val hidden = picked.count { it !in ui.rows }
    Column(Modifier.fillMaxWidth().background(Guild.wood800)) {
        HorizontalDivider(thickness = 2.dp, color = Guild.gold600)
        Row(Modifier.padding(horizontal = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            GuildIconButton(GuildIcons.Close, "Clear selection", actions::clearPicks)
            Text(
                "${picked.size} picked" + if (hidden > 0) ", $hidden not shown" else "",
                Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                color = Guild.onWood, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold,
            )
            GuildMenu(
                "More for the picked repos",
                listOf("Select all shown" to { actions.pick(ui.rows.map { it.entry.repo.id }) }, "Share JSON" to actions::share, "Copy JSON" to actions::copy),
            )
        }
        Row(Modifier.padding(start = 12.dp, end = 12.dp, bottom = 10.dp)) {
            ButtonRow {
                GuildButton("Mark reviewed", actions::markReviewed, Modifier.weight(1f).fillMaxHeight(), enabled = !picked.all { it.reviewed })
                GuildButton("Assess", { actions.openPanel(SavedPanel.Assess) }, Modifier.weight(1f).fillMaxHeight(), Tone.Gold, enabled = ui.assessment !is AssessmentStatus.Running)
            }
        }
    }
}

@Composable
fun NoticeSlip(notice: Notice?, modifier: Modifier) {
    Box(modifier.semantics { liveRegion = LiveRegionMode.Polite }) {
        if (notice == null) return@Box
        Parchment(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp), PaddingValues(start = 14.dp, end = 6.dp)) {
            Row(Modifier.heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(notice.text, Modifier.weight(1f), color = Guild.ink, style = MaterialTheme.typography.bodyMedium)
                notice.undo?.let { LinkButton("Undo", it) }
            }
        }
    }
}
