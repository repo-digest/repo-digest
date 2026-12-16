// T043: one saved repo. Stars and trend (FR-021b), the reviewed mark (FR-021a), and inline editing of its
// status and note (FR-019, FR-020). Archived and unavailable badges (T042). Remove is the list's (with undo).
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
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
import androidx.compose.ui.draw.alpha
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
import java.text.NumberFormat
import java.util.Locale

fun count(n: Long): String = NumberFormat.getIntegerInstance(Locale.US).format(n)

data class SavedRowUi(val entry: SavedEntry, val trend: StarTrend, val reviewed: Boolean, val unavailable: Boolean)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SavedItem(
    row: SavedRowUi,
    selected: Boolean,
    onToggleSelect: () -> Unit,
    onOpen: () -> Unit,
    onNote: (String) -> Unit,
    onStatus: (Status) -> Unit,
    onReviewed: (Boolean) -> Unit,
    onRemove: () -> Unit,
) {
    val repo = row.entry.repo
    val name = repo.nameWithOwner
    val note = row.entry.note.value
    var editing by remember(repo.id) { mutableStateOf(false) }
    Parchment(Modifier.fillMaxWidth().alpha(if (row.reviewed) 0.82f else 1f), padding = androidx.compose.foundation.layout.PaddingValues(start = 4.dp, end = 14.dp, top = 6.dp, bottom = 8.dp)) {
        Row(verticalAlignment = Alignment.Top) {
            Checkbox(
                selected, { onToggleSelect() },
                Modifier.semantics { contentDescription = "Select $name" },
                colors = CheckboxDefaults.colors(checkedColor = Guild.crimson500, uncheckedColor = Guild.inkSoft, checkmarkColor = Guild.parch50),
            )
            Column(Modifier.weight(1f).padding(top = 10.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Text(
                        name, Modifier.weight(1f).clickable(onClickLabel = "Open on GitHub", onClick = onOpen),
                        style = RepoName.copy(fontSize = 19.sp), color = Guild.link, overflow = TextOverflow.Ellipsis, maxLines = 2,
                    )
                    Spacer(Modifier.width(8.dp))
                    Text("★ ${count(row.trend.stars)}", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink, maxLines = 1)
                }
                if (repo.isArchived || row.unavailable) {
                    FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Gap) {
                        if (repo.isArchived) StateBadge("Archived")
                        if (row.unavailable) StateBadge("Unavailable")
                    }
                }
                Text(repo.description ?: "No description", Modifier.padding(top = 4.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft)
                if (editing) NoteEditor(name, note, { onNote(it); editing = false }, { editing = false })
                else if (note.isNotEmpty()) {
                    Text(
                        note, Modifier.padding(top = 6.dp).fillMaxWidth().background(Guild.gold300.copy(alpha = 0.25f), RoundedCornerShape(4.dp))
                            .padding(horizontal = 8.dp, vertical = 4.dp).semantics { contentDescription = "Note on $name: $note" },
                        style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
                    )
                }
                FlowRow(
                    Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp), itemVerticalAlignment = Alignment.CenterVertically,
                ) {
                    Trend(row.trend.perDay)
                    Spacer(Modifier.weight(1f))
                    StatusPicker(name, row.entry.status.value, onStatus)
                    ReviewedToggle(name, row.reviewed, onReviewed)
                }
                if (!editing) {
                    Row {
                        LinkButton(if (note.isNotEmpty()) "Edit note" else "Add note", { editing = true }, Modifier.semantics { contentDescription = "${if (note.isNotEmpty()) "Edit" else "Add"} note on $name" })
                        LinkButton("Remove", onRemove, Modifier.semantics { contentDescription = "Remove $name" }, color = Guild.crimson600)
                    }
                }
            }
        }
    }
}

@Composable
private fun StateBadge(text: String) {
    Text(
        text.uppercase(), Modifier.border(1.dp, Guild.inkSoft, RoundedCornerShape(3.dp)).padding(horizontal = 6.dp, vertical = 1.dp),
        style = MaterialTheme.typography.labelSmall, color = Guild.inkSoft,
    )
}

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
    val shape = RoundedCornerShape(50)
    Box {
        Row(
            Modifier.heightIn(min = 40.dp).background(bg, shape).border(1.dp, line, shape)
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
    val color = if (reviewed) Guild.emerald600 else Guild.inkSoft
    Row(
        Modifier.heightIn(min = 40.dp).border(1.dp, color, RoundedCornerShape(4.dp))
            .toggleable(reviewed, role = Role.Switch, onValueChange = onReviewed)
            .semantics { contentDescription = "Reviewed $name" }
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(if (reviewed) "✓ Reviewed" else "○ Reviewed", style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = color)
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
