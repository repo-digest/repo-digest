// T043: one saved repo. The short card shows its stars and trend (FR-021b), verdict, status and reviewed mark
// (FR-021a). Opened (FR-021k), it edits the status and note (FR-019, FR-020). Remove is the list's (with undo).
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.runtime.LaunchedEffect
import app.repodigest.domain.SavedEntry
import app.repodigest.domain.StarTrend
import app.repodigest.domain.Status
import app.repodigest.domain.verdictOf
import java.text.NumberFormat
import java.util.Locale

fun count(n: Long): String = NumberFormat.getIntegerInstance(Locale.US).format(n)

data class SavedRowUi(
    val entry: SavedEntry, val trend: StarTrend, val reviewed: Boolean, val unavailable: Boolean,
    /** An assessment judged it, so there is a report to open. */
    val assessed: Boolean = false,
)

@Composable
fun SavedItem(row: SavedRowUi, selected: Boolean, open: Boolean, actions: SavedActions) {
    val name = row.entry.repo.nameWithOwner
    val ring = if (selected) Modifier.border(2.dp, Guild.gold400, RoundedCornerShape(6.dp)) else Modifier
    Parchment(Modifier.fillMaxWidth().then(ring), padding = PaddingValues(0.dp)) {
        // The checkbox lies over the summary's left margin, so the rest of the card is one button.
        Box {
            Summary(row, open) { actions.toggleOpen(row.entry.repo.id) }
            Checkbox(
                selected, { actions.toggle(row.entry.repo.id) },
                Modifier.semantics { contentDescription = "Select $name" },
                colors = CheckboxDefaults.colors(checkedColor = Guild.crimson500, uncheckedColor = Guild.inkSoft, checkmarkColor = Guild.parch50),
            )
        }
        if (open) Details(row, actions)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Summary(row: SavedRowUi, open: Boolean, onToggle: () -> Unit) {
    val repo = row.entry.repo
    Column(
        Modifier.fillMaxWidth()
            .clickable(onClickLabel = if (open) "Close" else "Open", role = Role.Button, onClick = onToggle)
            .semantics { stateDescription = if (open) "Expanded" else "Collapsed" }
            .padding(start = 48.dp, end = 14.dp, top = 10.dp, bottom = 9.dp),
    ) {
        Row {
            Text(
                repo.nameWithOwner, Modifier.weight(1f).padding(end = 10.dp), style = RepoName.copy(fontSize = 19.sp, lineHeight = 24.sp),
                color = Guild.ink, overflow = TextOverflow.Ellipsis, maxLines = if (open) Int.MAX_VALUE else 2,
            )
            Text("★ ${count(row.trend.stars)}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink, maxLines = 1)
        }
        Row {
            Text(
                repo.description ?: "No description", Modifier.weight(1f).padding(end = 10.dp), style = MaterialTheme.typography.bodyMedium,
                color = Guild.inkSoft, overflow = TextOverflow.Ellipsis, maxLines = if (open) Int.MAX_VALUE else 1,
            )
            Trend(row.trend.perDay)
        }
        Row(Modifier.padding(top = 4.dp), verticalAlignment = Alignment.Bottom) {
            FlowRow(
                Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(5.dp),
                itemVerticalAlignment = Alignment.CenterVertically,
            ) {
                verdictOf(row.entry.note.value)?.let { VerdictSeal(it) }
                Text(row.entry.status.value.label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
                if (row.reviewed) Stamp("Reviewed")
                if (repo.isArchived) StateBadge("Archived", Guild.gold700)
                if (row.unavailable) StateBadge("Unavailable", Guild.crimson600)
            }
            Icon(GuildIcons.Chevron, null, Modifier.size(22.dp).rotate(if (open) 180f else 0f), tint = Guild.inkSoft)
        }
    }
}

/** The opened card: the whole note, and everything that changes the repo. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Details(row: SavedRowUi, actions: SavedActions) {
    val name = row.entry.repo.nameWithOwner
    val note = row.entry.note.value
    var editing by remember(row.entry.repo.id) { mutableStateOf(false) }
    Column(Modifier.padding(start = 48.dp, end = 14.dp, bottom = 4.dp)) {
        HorizontalDivider(color = Guild.parchEdge)
        if (editing) NoteEditor(name, note, { actions.note(row, it); editing = false }, { editing = false })
        else if (note.isNotEmpty()) {
            Text(
                note, Modifier.padding(top = 10.dp).fillMaxWidth().background(Guild.gold300.copy(alpha = 0.3f), RoundedCornerShape(4.dp))
                    .padding(horizontal = 10.dp, vertical = 6.dp).semantics { contentDescription = "Note on $name: $note" },
                style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
            )
        }
        FlowRow(
            Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp), itemVerticalAlignment = Alignment.CenterVertically,
        ) {
            StatusPicker(name, row.entry.status.value) { actions.status(row, it) }
            ReviewedToggle(name, row.reviewed) { actions.reviewed(row, it) }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(18.dp)) {
            InkLink("Open on GitHub", { actions.open(row) }, "Open $name on GitHub")
            if (row.assessed) InkLink("Full assessment", { actions.openReport(row) }, "Full assessment of $name")
            if (!editing) {
                val verb = if (note.isNotEmpty()) "Edit" else "Add"
                InkLink("$verb note", { editing = true }, "$verb note on $name")
            }
            InkLink("Remove", { actions.remove(row) }, "Remove $name", Guild.crimson600)
        }
    }
}

/** An ink stamp, never quite straight. */
@Composable
private fun Stamp(text: String) = Text(
    text, Modifier.rotate(-3f).border(2.dp, Guild.inkSoft, RoundedCornerShape(3.dp)).padding(horizontal = 7.dp, vertical = 1.dp),
    style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = Guild.inkSoft, maxLines = 1,
)

@Composable
private fun StateBadge(text: String, color: Color) = Text(
    text, Modifier.border(1.dp, color, RoundedCornerShape(3.dp)).padding(horizontal = 7.dp, vertical = 1.dp),
    style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = color, maxLines = 1,
)

@Composable
private fun Trend(perDay: Long?) {
    perDay ?: return
    val (arrow, color, label) = when {
        perDay > 0 -> Triple("▲", Guild.emerald600, "Up ${count(perDay)} stars per day")
        perDay < 0 -> Triple("▼", Guild.crimson600, "Down ${count(-perDay)} stars per day")
        else -> Triple("▬", Guild.inkSoft, "No change in stars since the last day")
    }
    Text(
        "$arrow ${if (perDay > 0) "+" else ""}${count(perDay)}/day", Modifier.semantics { contentDescription = label },
        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = color,
    )
}

@Composable
private fun StatusPicker(name: String, status: Status, onStatus: (Status) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val (fg, bg, line) = when (status) {
        Status.Using -> Triple(Guild.emerald600, Guild.emerald500.copy(alpha = 0.12f), Guild.emerald500)
        Status.Dropped -> Triple(Guild.inkSoft, Color(0x99FFFAEB), Guild.inkSoft.copy(alpha = 0.45f))
        else -> Triple(Guild.ink, Color(0x99FFFAEB), Guild.inkSoft.copy(alpha = 0.45f))
    }
    val shape = RoundedCornerShape(8.dp)
    Box {
        Row(
            Modifier.heightIn(min = 48.dp).background(bg, shape).border(1.dp, line, shape)
                .clickable(role = Role.DropdownList) { open = true }
                .semantics { contentDescription = "Status of $name"; stateDescription = status.label }
                .padding(start = 12.dp, end = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(status.label, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = fg)
            Icon(GuildIcons.Chevron, null, Modifier.padding(start = 4.dp).size(16.dp), tint = Guild.inkSoft)
        }
        DropdownMenu(open, { open = false }, containerColor = Guild.parch50) {
            Status.entries.forEach { s ->
                DropdownMenuItem({ Text(s.label, color = Guild.ink, style = MaterialTheme.typography.bodyMedium) }, { onStatus(s); open = false })
            }
        }
    }
}

@Composable
private fun ReviewedToggle(name: String, reviewed: Boolean, onReviewed: (Boolean) -> Unit) {
    Row(
        Modifier.heightIn(min = 48.dp).toggleable(reviewed, role = Role.Checkbox, onValueChange = onReviewed)
            .semantics { contentDescription = "Reviewed $name" },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Checkbox(
            reviewed, null, Modifier.padding(end = 8.dp),
            colors = CheckboxDefaults.colors(checkedColor = Guild.emerald600, uncheckedColor = Guild.inkSoft, checkmarkColor = Guild.parch50),
        )
        Text("Reviewed", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
    }
}

@Composable
private fun NoteEditor(name: String, initial: String, onSave: (String) -> Unit, onCancel: () -> Unit) {
    var draft by remember { mutableStateOf(initial) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(Unit) { focus.requestFocus() }
    Column(Modifier.padding(top = 8.dp)) {
        OutlinedTextField(
            draft, { draft = it },
            Modifier.fillMaxWidth().heightIn(min = 96.dp).focusRequester(focus).semantics { contentDescription = "Note for $name" },
            textStyle = MaterialTheme.typography.bodyMedium.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            GuildButton("Cancel", onCancel)
            GuildButton("Save note", { onSave(draft) }, tone = Tone.Gold)
        }
    }
}

@Composable
fun parchmentFieldColors() = androidx.compose.material3.OutlinedTextFieldDefaults.colors(
    focusedContainerColor = Color(0xFFFFFBF0), unfocusedContainerColor = Color(0xFFF6EBD0),
    focusedBorderColor = Guild.gold600, unfocusedBorderColor = Guild.inkSoft.copy(alpha = 0.5f),
    focusedTextColor = Guild.ink, unfocusedTextColor = Guild.ink, cursorColor = Guild.crimson500,
    focusedPlaceholderColor = Guild.inkSoft, unfocusedPlaceholderColor = Guild.inkSoft,
    focusedLabelColor = Guild.inkSoft, unfocusedLabelColor = Guild.inkSoft,
)
