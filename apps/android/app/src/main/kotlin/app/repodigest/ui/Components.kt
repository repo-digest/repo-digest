package app.repodigest.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.sp
import app.repodigest.domain.LessonResult
import app.repodigest.domain.Rank
import app.repodigest.domain.Verdict

/** The tavern wall: dark planks with candlelight from above. */
fun Modifier.woodWall(): Modifier = background(Brush.verticalGradient(listOf(Guild.wood800, Guild.wood900, Guild.wood950)))
    .drawBehind {
        val plank = 46.dp.toPx()
        var y = plank
        while (y < size.height) {
            drawLine(Guild.wood950.copy(alpha = 0.55f), Offset(0f, y), Offset(size.width, y), 1.5.dp.toPx())
            y += plank
        }
        drawRect(Brush.radialGradient(listOf(Guild.gold400.copy(alpha = 0.10f), Color.Transparent), Offset(size.width / 2, 0f), size.width))
    }

private val ParchmentShape = RoundedCornerShape(6.dp)

/** A sheet of parchment pinned to the wall: where every piece of content sits. */
@Composable
fun Parchment(modifier: Modifier = Modifier, padding: PaddingValues = PaddingValues(16.dp), content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .shadow(6.dp, ParchmentShape, ambientColor = Color.Black, spotColor = Color.Black)
            .clip(ParchmentShape)
            .background(Brush.verticalGradient(listOf(Guild.parch50, Guild.parch100, Guild.parch200)))
            .border(1.dp, Guild.parchEdge.copy(alpha = 0.7f), ParchmentShape)
            .padding(padding),
        content = content,
    )
}

/** Small caps eyebrow above a screen's title, e.g. "Quest board". The action wraps below when the text is too large to share a line. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ScreenHeader(eyebrow: String, title: String, modifier: Modifier = Modifier, action: @Composable RowScope.() -> Unit = {}) {
    FlowRow(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, itemVerticalAlignment = Alignment.Bottom) {
        Column {
            Text(eyebrow.uppercase(), style = MaterialTheme.typography.labelMedium, color = Guild.gold400)
            Text(title, style = MaterialTheme.typography.headlineSmall, color = Guild.onWood)
        }
        Row(verticalAlignment = Alignment.Bottom, content = action)
    }
}

enum class Tone { Save, Skip, Gold, Plain }

/** A guild button: emerald to save, crimson to skip, gold for the main action, wood for the rest. */
@Composable
fun GuildButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    tone: Tone = Tone.Plain,
    icon: ImageVector? = null,
    enabled: Boolean = true,
) {
    val (top, bottom, fg) = when (tone) {
        Tone.Save -> Triple(Guild.emerald500, Guild.emerald600, Color(0xFFF1FBE9))
        Tone.Skip -> Triple(Guild.crimson500, Guild.crimson600, Color(0xFFFDEEE9))
        Tone.Gold -> Triple(Guild.gold300, Guild.gold500, Guild.ink)
        Tone.Plain -> Triple(Guild.wood700, Guild.wood800, Guild.onWood)
    }
    val shape = RoundedCornerShape(8.dp)
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = modifier
            .heightIn(min = 48.dp)
            .background(if (enabled) Brush.verticalGradient(listOf(top, bottom)) else Brush.verticalGradient(listOf(Guild.wood800, Guild.wood800)), shape)
            .border(1.dp, if (enabled) Guild.gold600 else Guild.wood600, shape),
        shape = shape,
        colors = ButtonDefaults.buttonColors(
            containerColor = Color.Transparent, contentColor = fg,
            disabledContainerColor = Color.Transparent, disabledContentColor = Guild.onWoodSoft.copy(alpha = 0.6f),
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
    ) {
        if (icon != null) {
            Icon(icon, null, Modifier.iconSize(18.sp))
            Box(Modifier.size(8.dp))
        }
        Text(text, style = MaterialTheme.typography.labelLarge, maxLines = 2, textAlign = TextAlign.Center)
    }
}

/** Buttons side by side, all as tall as the tallest, since at large text one label can wrap and its neighbour not. */
@Composable
fun ButtonRow(content: @Composable RowScope.() -> Unit) =
    Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp), content = content)

/** A text-only action, e.g. "Paste verdicts" or "Undo". */
@Composable
fun LinkButton(text: String, onClick: () -> Unit, modifier: Modifier = Modifier, color: Color = Guild.link, enabled: Boolean = true) {
    TextButton(onClick, modifier.heightIn(min = 48.dp), enabled = enabled, contentPadding = PaddingValues(horizontal = 8.dp)) {
        Text(
            text, color = if (enabled) color else color.copy(alpha = 0.4f), style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

enum class ChipKind { Source, Tag, Unknown }

@Composable
fun GuildChip(
    text: String,
    modifier: Modifier = Modifier,
    kind: ChipKind = ChipKind.Source,
    onWood: Boolean = false,
    trailing: @Composable (() -> Unit)? = null,
) {
    // On parchment the chips are tints; on the wood wall they need a solid parchment body to stay readable.
    val (fg, bg, line) = if (onWood) when (kind) {
        ChipKind.Source -> Triple(Guild.inkSoft, Guild.parch100, Guild.gold600)
        ChipKind.Tag -> Triple(Guild.crimson600, Color(0xFFF8E7DC), Guild.crimson500.copy(alpha = 0.6f))
        ChipKind.Unknown -> Triple(Guild.gold700, Color(0xFFF6E2AE), Guild.gold600)
    } else when (kind) {
        ChipKind.Source -> Triple(Guild.inkSoft, Color(0x66FFFAEB), Guild.inkSoft.copy(alpha = 0.35f))
        ChipKind.Tag -> Triple(Guild.crimson600, Guild.crimson500.copy(alpha = 0.10f), Guild.crimson500.copy(alpha = 0.4f))
        ChipKind.Unknown -> Triple(Guild.gold700, Guild.gold400.copy(alpha = 0.25f), Guild.gold600)
    }
    val shape = RoundedCornerShape(5.dp)
    Row(
        modifier.background(bg, shape).border(1.dp, line, shape).padding(start = 9.dp, end = if (trailing != null) 0.dp else 9.dp, top = 2.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(text, color = fg, fontSize = 15.sp, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.bodyMedium)
        trailing?.invoke()
    }
}

/** A wax seal with the quest's rank. */
@Composable
fun RankSeal(rank: Rank, modifier: Modifier = Modifier) {
    val (hi, mid, lo) = when (rank) {
        Rank.S -> Triple(Color(0xFFE2685A), Guild.crimson500, Guild.crimson700)
        Rank.A -> Triple(Color(0xFF9D7FF0), Guild.arcane500, Guild.arcane700)
        Rank.B -> Triple(Color(0xFF5A8CC4), Color(0xFF2F5F96), Color(0xFF1B3A5E))
        Rank.C -> Triple(Guild.emerald400, Guild.emerald500, Guild.emerald700)
        Rank.D -> Triple(Color(0xFFB38A55), Color(0xFF8A6233), Color(0xFF5A3D1D))
    }
    Box(
        modifier
            .semantics { contentDescription = "Rank ${rank.name} quest" }
            .rotate(-8f)
            .size(40.dp)
            .shadow(3.dp, CircleShape)
            .background(Brush.radialGradient(listOf(hi, mid, lo)), CircleShape)
            .then(if (rank == Rank.S) Modifier.border(BorderStroke(2.dp, Guild.gold400), CircleShape) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        Text(rank.name, fontFamily = Cinzel, fontWeight = FontWeight.Black, fontSize = 19.sp, color = if (rank == Rank.S) Guild.gold200 else Color(0xFFFFF3D6))
    }
}

/** A centred message on the wall, e.g. an empty state. */
@Composable
fun WallMessage(text: String, modifier: Modifier = Modifier) {
    Text(text, modifier.fillMaxWidth().padding(24.dp), color = Guild.onWoodSoft, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
}

@Composable
fun Centered(modifier: Modifier = Modifier, content: @Composable BoxScope.() -> Unit) = Box(modifier, contentAlignment = Alignment.Center, content = content)

val Gap = Arrangement.spacedBy(8.dp)

/** An icon beside text, sized in sp so it grows with the user's font scale like its label does. */
@Composable
fun Modifier.iconSize(size: TextUnit): Modifier = size(with(LocalDensity.current) { size.toDp() })

/** A link, flush with the text around it. `label` tells apart links that look the same. */
@Composable
fun InkLink(text: String, onClick: () -> Unit, label: String = text, color: Color = Guild.link) {
    Box(
        Modifier.heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.CenterStart,
    ) {
        Text(text, color = color, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun VerdictSeal(verdict: Verdict) = when (verdict) {
    Verdict.Adopt -> Seal(verdict.name, Guild.emerald600, Guild.emerald700)
    Verdict.Trial -> Seal(verdict.name, Guild.gold700, Color(0xFF553A0B))
    Verdict.Watch -> Seal(verdict.name, Guild.arcane700, Color(0xFF2E1C62))
    Verdict.Skip -> Seal(verdict.name, Guild.crimson600, Guild.crimson700)
}

@Composable
fun ResultSeal(result: LessonResult) = when (result) {
    LessonResult.Proven -> Seal(result.label, Guild.emerald600, Guild.emerald700)
    LessonResult.NotProven -> Seal(result.label, Guild.gold700, Color(0xFF553A0B))
    LessonResult.Already -> Seal(result.label, Guild.arcane700, Color(0xFF2E1C62))
    LessonResult.Rejected -> Seal(result.label, Guild.crimson600, Guild.crimson700)
}

/** A blob of wax, pressed by hand: no two corners alike. It always has a word, so the color is never the only sign. */
@Composable
private fun Seal(text: String, hi: Color, lo: Color) {
    val shape = RoundedCornerShape(topStartPercent = 60, topEndPercent = 46, bottomEndPercent = 56, bottomStartPercent = 44)
    Box(
        Modifier.shadow(2.dp, shape).background(Brush.verticalGradient(listOf(hi, lo)), shape)
            .border(1.5.dp, Color.White.copy(alpha = 0.18f), shape).padding(horizontal = 11.dp, vertical = 2.dp),
    ) {
        Text(text, color = Color(0xFFFFF8E6), style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.Bold, maxLines = 1)
    }
}
