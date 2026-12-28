// FR-021f: start an assessment of the picked repos, follow it, and look at its verdicts before applying them.
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.repodigest.domain.AssessmentRun
import app.repodigest.domain.AssessmentStage
import app.repodigest.domain.MAX_ASSESSED_REPOS
import app.repodigest.domain.Rules
import app.repodigest.domain.VerdictPlan
import app.repodigest.domain.assessmentProgress
import kotlinx.coroutines.delay
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

fun plural(n: Int, one: String) = "$n ${if (n == 1) one else one + "s"}"

/** Where the latest assessment stands, for the one line above the list. */
sealed interface AssessmentStatus {
    data object None : AssessmentStatus
    data class Running(val repos: Int, val stage: AssessmentStage?) : AssessmentStatus
    data object Failed : AssessmentStatus
    data class Ready(val verdicts: Int) : AssessmentStatus
    /** Nothing is waiting, but the last run's report and verification prompt can still be opened. */
    data object Handled : AssessmentStatus
}

@Composable
fun AssessmentLine(status: AssessmentStatus, now: () -> Instant, onOpen: () -> Unit, onOpenRun: () -> Unit, onDismiss: () -> Unit, otherwise: @Composable () -> Unit) {
    when (status) {
        AssessmentStatus.None, AssessmentStatus.Handled -> otherwise()
        is AssessmentStatus.Running -> RunningAssessment(status, now)
        AssessmentStatus.Failed -> {
            StatusText("The assessment failed. Nothing changed in your list.")
            Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                InkLink("Open the run", onOpenRun, color = Guild.gold300)
                InkLink("Dismiss", onDismiss, color = Guild.gold300)
            }
        }
        is AssessmentStatus.Ready -> LedgerLine("${plural(status.verdicts, "verdict")} ready", "Look at them", onOpen)
    }
}

/** One line on the wall: what there is, and what can be done about it. */
@Composable
fun LedgerLine(text: String, action: String? = null, onAction: () -> Unit = {}) {
    Row(Modifier.fillMaxWidth().heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(text, Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite }, color = Guild.onWoodSoft, style = MaterialTheme.typography.bodyMedium)
        action?.let { LinkButton(it, onAction, color = Guild.gold300) }
    }
}

/** FR-021i: a bar with GitHub's own steps. In between, it moves by the time that such a run usually takes. */
@Composable
private fun RunningAssessment(status: AssessmentStatus.Running, now: () -> Instant) {
    val at by produceState(now()) {
        while (true) {
            delay(1000)
            value = now()
        }
    }
    val progress = assessmentProgress(status.stage, status.repos, at)
    StatusText("Assessing ${plural(status.repos, "repo")}. You can leave the app.")
    LinearProgressIndicator(
        { progress.percent / 100f },
        Modifier.padding(top = 8.dp).fillMaxWidth().height(10.dp).semantics { contentDescription = "Assessment progress" },
        color = Guild.gold400, trackColor = Guild.wood950, gapSize = 0.dp, drawStopIndicator = {},
    )
    StatusText(progress.text)
}

@Composable
private fun StatusText(text: String) = Text(
    text, Modifier.padding(top = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
    color = Guild.onWood, style = MaterialTheme.typography.bodyMedium,
)

/** The last look before an assessment starts: how many repos, and by which rules. */
@Composable
fun StartAssessment(repos: Int, gone: List<String>, rules: Rules, busy: Boolean, error: String?, onRules: (Rules) -> Unit, onStart: () -> Unit, onCancel: () -> Unit) {
    GuildSheet("Assess repos", onCancel, {
        GuildButton("Cancel", onCancel, Modifier.weight(1f).fillMaxHeight(), enabled = !busy)
        GuildButton(
            if (busy) "Starting…" else if (repos == 0) "Assess" else "Assess ${plural(repos, "repo")}",
            onStart, Modifier.weight(1.4f).fillMaxHeight(), Tone.Gold, enabled = !busy && gone.isEmpty() && repos in 1..MAX_ASSESSED_REPOS,
        )
    }) {
        Text(
            "Claude reads each repo's code, issues and releases, and gives a verdict. Each run uses your Claude subscription.",
            style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
        )
        Spacer(Modifier.height(10.dp))
        Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Rules.entries.forEach { r -> RulesChoice(r, r == rules, !busy, Modifier.weight(1f)) { onRules(r) } }
        }
        Hint(
            when (rules) {
                Rules.Work -> "A tool that breaks your work rules is marked down."
                Rules.Personal -> "Your work rules are left out."
            },
        )
        val problem = error
            ?: "Close this and select the repos to assess.".takeIf { repos == 0 }
            ?: "Select $MAX_ASSESSED_REPOS repos at most. You have $repos.".takeIf { repos > MAX_ASSESSED_REPOS }
            ?: "No longer on GitHub: ${gone.joinToString(", ")}. Unselect it first.".takeIf { gone.isNotEmpty() }
        problem?.let {
            Text(
                it, Modifier.padding(top = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, color = Guild.crimson600,
            )
        }
    }
}

@Composable
private fun RulesChoice(rules: Rules, selected: Boolean, enabled: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(8.dp)
    Box(
        modifier.heightIn(min = 48.dp)
            .background(if (selected) Guild.gold400 else Guild.parch50, shape)
            .border(1.dp, if (selected) Guild.gold700 else Guild.parchEdge, shape)
            .selectable(selected, enabled = enabled, role = Role.RadioButton, onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Text("${rules.label} rules", color = Guild.ink, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center)
    }
}

private val day = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.UK)

/** A finished run. While it waits it can be applied or discarded; afterwards it only offers its report and prompt. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AssessedVerdicts(
    run: AssessmentRun, plan: VerdictPlan, waiting: Boolean,
    /** Opens the whole report, or the part on one repo. */
    onReport: (String?) -> Unit, onShareHandoff: () -> Unit, onApply: () -> Unit, onDiscard: () -> Unit, onClose: () -> Unit,
) {
    GuildSheet(if (waiting) "${plural(plan.matched.size, "verdict")} ready" else "Last assessment", onClose, {
        GuildButton(if (waiting) "Later" else "Close", onClose, Modifier.weight(1f).fillMaxHeight())
        if (waiting) GuildButton(applyLabel(plan.matched.size), onApply, Modifier.weight(1.4f).fillMaxHeight(), Tone.Gold)
    }) {
        Text(
            "Assessed ${day.format(Instant.parse(run.finishedAt).atZone(ZoneId.systemDefault()))} by your ${run.rules.label.lowercase()} rules." +
                if (waiting) " Applying writes each verdict in the repo's note, marks it reviewed, and drops the ones to skip." else "",
            style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft,
        )
        VerdictRows(plan, onReport)
        FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            InkLink("Whole report", { onReport(null) })
            if (run.handoff.isNotEmpty()) InkLink("Verification prompt", onShareHandoff)
            if (waiting) InkLink("Discard", onDiscard, color = Guild.crimson600)
        }
    }
}
