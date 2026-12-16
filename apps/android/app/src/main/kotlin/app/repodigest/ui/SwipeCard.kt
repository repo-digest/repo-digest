// FR-010–FR-013. All repo text is plain text.
package app.repodigest.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.repodigest.domain.Card
import app.repodigest.domain.gainLabel
import app.repodigest.domain.questRank

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun SwipeCard(card: Card, onOpen: () -> Unit, modifier: Modifier = Modifier) {
    val repo = card.repo
    Parchment(modifier.fillMaxWidth(), padding = androidx.compose.foundation.layout.PaddingValues(18.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            if (card.isWildcard) WildcardBadge()
            else Text("GUILD REQUEST", style = MaterialTheme.typography.labelMedium, color = Guild.inkSoft)
            Spacer(Modifier.weight(1f))
            questRank(card.gain)?.let { RankSeal(it) }
        }
        Spacer(Modifier.height(10.dp))
        Text(repo.nameWithOwner, style = RepoName, color = Guild.ink, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(6.dp))
        Text(card.summary, style = MaterialTheme.typography.bodyLarge, color = Guild.ink, maxLines = 5, overflow = TextOverflow.Ellipsis)
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(GuildIcons.Coin, null, Modifier.iconSize(20.sp), tint = Guild.gold600)
            Spacer(Modifier.size(6.dp))
            Text("Bounty ", style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft, fontStyle = FontStyle.Italic)
            Text(gainLabel(card.gain, card.sightings), style = MaterialTheme.typography.bodyMedium, color = Guild.ink, fontWeight = FontWeight.Bold)
        }
        Spacer(Modifier.height(12.dp))
        FlowRow(Modifier.semantics { contentDescription = "Spotted on" }, horizontalArrangement = Gap, verticalArrangement = Gap) {
            card.sightings.forEach { GuildChip(it.source.label) }
        }
        Spacer(Modifier.height(8.dp))
        if (card.matchedTags.isEmpty()) {
            Text("Doesn't match your tags", style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft, fontStyle = FontStyle.Italic)
        } else {
            FlowRow(Modifier.semantics { contentDescription = "Matches your tags" }, horizontalArrangement = Gap, verticalArrangement = Gap) {
                card.matchedTags.forEach { GuildChip(it, kind = ChipKind.Tag) }
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(Modifier.padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            LinkButton("Open on GitHub", onOpen)
            Icon(GuildIcons.External, null, Modifier.iconSize(16.sp), tint = Guild.link)
        }
    }
}

@Composable
private fun WildcardBadge() {
    val shape = RoundedCornerShape(50)
    Row(
        Modifier.background(Brush.linearGradient(listOf(Guild.arcane500, Guild.arcane700)), shape).padding(start = 8.dp, end = 11.dp, top = 3.dp, bottom = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(5.dp),
    ) {
        Icon(GuildIcons.Sparkle, null, Modifier.size(14.dp), tint = Color(0xFFFFF6C9))
        Text("WILDCARD", style = MaterialTheme.typography.labelMedium, color = Guild.arcane200)
    }
}
