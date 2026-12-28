// T043a / FR-021d: paste the verdict table from an evaluation chat, preview what it matched, then apply each
// verdict to its saved repo (note verdict line, reviewed, and dropped for Skip).
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.repodigest.domain.SavedEdit
import app.repodigest.domain.SavedFile
import app.repodigest.domain.Verdict
import app.repodigest.domain.VerdictPlan
import app.repodigest.domain.parseVerdicts
import app.repodigest.domain.planVerdicts

@Composable
fun PasteVerdicts(saved: SavedFile, shared: String?, readClipboard: () -> String?, onApply: (Map<String, SavedEdit>, Int) -> Unit, onCancel: () -> Unit) {
    var text by rememberSaveable(shared) { mutableStateOf(shared.orEmpty()) }
    val plan = planVerdicts(parseVerdicts(text), saved)
    val n = plan.matched.size
    Parchment(Modifier.fillMaxWidth().semantics { contentDescription = "Paste verdicts" }) {
        Text(
            "Paste the chat's reply. Its verdict table (name, verdict, reason) fills in each repo's note, marks it reviewed, and drops the ones to skip.",
            style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
        )
        LinkButton("Paste from clipboard", { readClipboard()?.let { text = it } })
        OutlinedTextField(
            text, { text = it }, Modifier.fillMaxWidth().heightIn(min = 120.dp).semantics { contentDescription = "Chat reply" },
            placeholder = { Text("| name | verdict | reason |") }, textStyle = MaterialTheme.typography.bodySmall.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        if (text.isNotBlank() && n == 0 && plan.unknown.isEmpty()) {
            Hint("No verdict table found. Paste a table with name, verdict and reason columns.")
        }
        VerdictRows(plan)
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GuildButton("Cancel", onCancel, Modifier.weight(1f))
            GuildButton(
                applyLabel(n),
                { onApply(plan.edits, n) }, Modifier.weight(1.4f), Tone.Gold, enabled = n > 0,
            )
        }
    }
}

fun applyLabel(n: Int) = if (n == 0) "Apply verdicts" else "Apply $n ${if (n == 1) "verdict" else "verdicts"}"

/** What applying the plan changes: each matched repo with its verdict, then the names that match nothing. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun VerdictRows(plan: VerdictPlan) {
    plan.matched.forEach { m ->
        FlowRow(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(m.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold, color = Guild.ink)
            VerdictBadge(m.verdict)
            if (m.reason.isNotEmpty()) Text(m.reason, style = MaterialTheme.typography.bodySmall, color = Guild.inkSoft)
        }
    }
    if (plan.unknown.isNotEmpty()) Hint("Not in your saved list: ${plan.unknown.joinToString(", ")}")
}

@Composable
fun Hint(text: String) = Text(text, Modifier.padding(top = 6.dp), style = MaterialTheme.typography.bodySmall, color = Guild.inkSoft)

@Composable
private fun VerdictBadge(verdict: Verdict) {
    val (fg, bg) = when (verdict) {
        Verdict.Adopt -> Guild.emerald600 to Guild.emerald500.copy(alpha = 0.12f)
        Verdict.Trial -> Guild.link to Guild.link.copy(alpha = 0.10f)
        Verdict.Watch -> Guild.gold700 to Guild.gold500.copy(alpha = 0.18f)
        Verdict.Skip -> Guild.crimson600 to Guild.crimson500.copy(alpha = 0.12f)
    }
    Text(
        verdict.name, Modifier.background(bg, RoundedCornerShape(3.dp)).padding(horizontal = 6.dp),
        style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, color = fg,
    )
}
