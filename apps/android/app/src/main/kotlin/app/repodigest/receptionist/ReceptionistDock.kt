// The receptionist's dock, docked above the tabs so she never covers content. A line types out while she
// talks, then the bubble folds away after a reading pause. Tapping her brings the line back (or, while it's
// showing, gets a reaction); she can be tucked away to a small tab.
package app.repodigest.receptionist

import androidx.compose.animation.animateContentSize
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import app.repodigest.ui.Guild
import app.repodigest.ui.GuildIcons
import kotlinx.coroutines.delay

private const val TYPE_MS = 24L

/** How long a finished line stays up: a base pause plus reading time per character. */
private fun readMs(text: String) = 3000L + text.length * 45L

@Composable
fun ReceptionistDock(
    line: SpokenLine,
    minimized: Boolean,
    avatar: AvatarStatus,
    animate: Boolean,
    onMinimized: (Boolean) -> Unit,
    onPoke: () -> Unit,
    onAvatarFail: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    if (minimized) {
        Box(modifier.fillMaxWidth(), contentAlignment = Alignment.CenterEnd) {
            Box(
                Modifier.padding(end = 12.dp, bottom = 4.dp).size(48.dp).clip(CircleShape)
                    .clickable(onClickLabel = "Call the receptionist back") { onMinimized(false) }
                    .semantics { contentDescription = "Call the receptionist back" },
                contentAlignment = Alignment.Center,
            ) { Medallion(36) }
        }
        return
    }
    var typed by remember(line.id) { mutableIntStateOf(if (animate) 0 else line.text.length) }
    var faded by remember(line.id) { mutableStateOf(false) }
    val done = typed >= line.text.length
    LaunchedEffect(line.id, animate) {
        while (animate && typed < line.text.length) {
            delay(TYPE_MS)
            typed++
        }
    }
    LaunchedEffect(line.id, done, faded) {
        if (done && !faded && animate) {
            delay(readMs(line.text))
            faded = true
        }
    }
    // Only the Live2D receptionist has a name; the crest stand-in is just the desk.
    val name = if (avatar is AvatarStatus.Ready) "Mao" else null
    Row(
        modifier.fillMaxWidth().animateContentSize().padding(start = 12.dp, end = 4.dp, top = 4.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Box(Modifier.weight(1f).padding(bottom = 8.dp)) {
            if (!faded) {
                Column(
                    Modifier.fillMaxWidth()
                        .background(Brush.verticalGradient(listOf(Guild.parch50, Guild.parch100)), RoundedCornerShape(10.dp))
                        .border(1.dp, Guild.gold600, RoundedCornerShape(10.dp))
                        .clickable(onClickLabel = "Show the whole line") { typed = line.text.length }
                        .padding(horizontal = 12.dp, vertical = 8.dp)
                        .semantics(mergeDescendants = true) {
                            liveRegion = LiveRegionMode.Polite
                            contentDescription = "${name?.let { "$it, guild" } ?: "Guild"} receptionist: ${line.text}"
                        },
                ) {
                    Text(
                        buildAnnotatedString {
                            if (name != null) {
                                withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = Guild.crimson600)) { append(name) }
                                withStyle(SpanStyle(color = Guild.inkSoft)) { append("  Guild receptionist") }
                            } else {
                                withStyle(SpanStyle(fontWeight = FontWeight.Bold, color = Guild.crimson600)) { append("Guild receptionist") }
                            }
                        },
                        style = MaterialTheme.typography.labelSmall,
                    )
                    // The unsaid rest is laid out but invisible, so the bubble doesn't grow as she talks.
                    Text(
                        buildAnnotatedString {
                            append(line.text.take(typed))
                            withStyle(SpanStyle(color = Color.Transparent)) { append(line.text.drop(typed)) }
                        },
                        style = MaterialTheme.typography.bodyMedium, color = Guild.ink,
                    )
                }
            }
        }
        Box(Modifier.size(width = 104.dp, height = 120.dp)) {
            Box(
                Modifier.fillMaxWidth().heightIn(min = 120.dp)
                    .clickable(onClickLabel = "Talk to the receptionist") { if (faded) faded = false else onPoke() }
                    .semantics { contentDescription = "Talk to the receptionist" },
                contentAlignment = Alignment.BottomCenter,
            ) {
                if (avatar is AvatarStatus.Ready) Live2D.Portrait(avatar.modelJson, line.mood, line.id, talking = !done, animate, onAvatarFail, Modifier.size(104.dp, 120.dp))
                else Medallion(84, Modifier.padding(bottom = 10.dp))
            }
            IconButton(
                { onMinimized(true) },
                Modifier.align(Alignment.TopEnd).size(40.dp).semantics { contentDescription = "Tuck the receptionist away" },
            ) {
                Icon(GuildIcons.Chevron, null, Modifier.size(18.dp).background(Guild.wood800.copy(alpha = 0.8f), CircleShape).padding(2.dp), tint = Guild.gold300)
            }
        }
    }
}

/** The stand-in when Mao can't come in: the guild's crest on a gold medallion. */
@Composable
private fun Medallion(size: Int, modifier: Modifier = Modifier) {
    Box(
        modifier.size(size.dp)
            .background(Brush.radialGradient(listOf(Guild.gold300, Guild.gold500, Guild.gold700)), CircleShape)
            .border(2.dp, Guild.gold200, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        Icon(GuildIcons.Crest, null, Modifier.size((size * 0.6f).dp), tint = Guild.wood900)
    }
}

