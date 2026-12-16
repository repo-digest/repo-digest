// T038 / FR-005b, FR-009, FR-014, FR-015, FR-016, FR-018: the quest board.
package app.repodigest.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.repodigest.domain.Board
import app.repodigest.domain.Card
import app.repodigest.domain.DigestFile
import kotlinx.coroutines.launch

/** What the last swipe was, so it can be undone (one level, FR-015). */
data class LastSwipe(val repoId: Long, val save: Boolean)

@Composable
fun TodayScreen(
    digest: DigestFile?,
    board: Board?,
    isToday: Boolean,
    last: LastSwipe?,
    contentPadding: PaddingValues,
    onChoose: (Card, Boolean) -> Unit,
    onUndo: () -> Unit,
    onMore: () -> Unit,
    onOpen: (Card) -> Unit,
) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(contentPadding).padding(horizontal = 16.dp),
    ) {
        if (digest == null || board == null) {
            WallMessage("No digest yet. The first one is built at about 04:37 Singapore time.")
            return@Column
        }
        Spacer(Modifier.height(12.dp))
        ScreenHeader("Quest board", if (isToday) "Today's quests" else "Quests from ${digest.date}")
        if (digest.failedSources.isNotEmpty()) {
            Text(
                "${digest.failedSources.joinToString(", ") { it.label }} unavailable today.",
                Modifier.padding(top = 4.dp), color = Guild.gold300, style = MaterialTheme.typography.bodySmall,
            )
        }
        Spacer(Modifier.height(12.dp))
        val top = board.unswiped.firstOrNull()
        when {
            digest.cards.isEmpty() -> WallMessage("No cards available today.")
            top == null -> BoardClear(board.moreLabel, onMore)
            else -> {
                Text("${board.unswiped.size} left", color = Guild.onWoodSoft, style = MaterialTheme.typography.bodySmall)
                Spacer(Modifier.height(6.dp))
                SwipeableCard(top, onChoose, onOpen)
                Spacer(Modifier.height(14.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    GuildButton("Skip", { onChoose(top, false) }, Modifier.weight(1f), Tone.Skip, GuildIcons.Skip)
                    GuildButton("Save", { onChoose(top, true) }, Modifier.weight(1f), Tone.Save, GuildIcons.Save)
                }
            }
        }
        if (last != null) {
            Spacer(Modifier.height(10.dp))
            GuildButton("Undo ${if (last.save) "save" else "skip"}", onUndo, Modifier.align(Alignment.CenterHorizontally), icon = GuildIcons.Undo)
        }
        Spacer(Modifier.height(16.dp))
    }
}

@Composable
private fun BoardClear(moreLabel: String?, onMore: () -> Unit) {
    Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(GuildIcons.Tankard, null, Modifier.size(56.dp), tint = Guild.gold400)
        Spacer(Modifier.height(8.dp))
        Text("All done for today.", style = MaterialTheme.typography.titleLarge, color = Guild.onWood)
        Text(
            "The quest board is clear. Rest at the tavern until the next posting.",
            Modifier.padding(top = 4.dp, start = 16.dp, end = 16.dp), color = Guild.onWoodSoft,
            style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center,
        )
        if (moreLabel != null) {
            Spacer(Modifier.height(16.dp))
            GuildButton(moreLabel, onMore, tone = Tone.Gold)
        }
    }
}

/** Drag right to save, left to skip; a short drag springs back. Screen readers get the same as actions. */
@Composable
private fun SwipeableCard(card: Card, onChoose: (Card, Boolean) -> Unit, onOpen: (Card) -> Unit) {
    val offset = remember(card.repo.id) { Animatable(0f) }
    val appear = remember(card.repo.id) { Animatable(0f) }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val distance = with(density) { 110.dp.toPx() }
    val fling = with(density) { 600.dp.toPx() }
    LaunchedEffect(card.repo.id) { appear.animateTo(1f, tween(220)) }
    Box(
        Modifier
            // Before the transform, so drags are measured on the screen, not in the moving, tilting card.
            .pointerInput(card.repo.id) {
                val tracker = VelocityTracker()
                var x = 0f
                detectHorizontalDragGestures(
                    onDragStart = { tracker.resetTracking(); x = offset.value },
                    onHorizontalDrag = { change, delta ->
                        tracker.addPosition(change.uptimeMillis, change.position)
                        x += delta
                        val to = x
                        scope.launch { offset.snapTo(to) }
                    },
                    onDragEnd = {
                        val v = tracker.calculateVelocity().x
                        val save = x > distance || v > fling
                        val skip = x < -distance || v < -fling
                        scope.launch {
                            if (save || skip) {
                                offset.animateTo(if (save) size.width * 1.5f else -size.width * 1.5f, tween(160))
                                onChoose(card, save)
                            } else offset.animateTo(0f)
                        }
                    },
                    onDragCancel = { scope.launch { offset.animateTo(0f) } },
                )
            }
            .graphicsLayer {
                translationX = offset.value
                translationY = (1 - appear.value) * 12.dp.toPx()
                alpha = appear.value
                rotationZ = offset.value / 40f
            }
            .semantics {
                customActions = listOf(
                    CustomAccessibilityAction("Save") { onChoose(card, true); true },
                    CustomAccessibilityAction("Skip") { onChoose(card, false); true },
                )
            },
    ) {
        SwipeCard(card, { onOpen(card) })
    }
}
