// FR-023: view and edit the chosen tags after setup.
package app.repodigest.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.dp
import app.repodigest.receptionist.AvatarAssets
import app.repodigest.receptionist.AvatarStatus

@Composable
fun TagsScreen(
    active: List<String>,
    topics: Topics,
    avatar: AvatarStatus,
    contentPadding: PaddingValues,
    onAdd: (String) -> Unit,
    onRemove: (String) -> Unit,
    onRetryAvatar: () -> Unit,
) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(contentPadding).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(12.dp))
        ScreenHeader("Guild charter", "Your tags")
        Spacer(Modifier.height(8.dp))
        Text(
            "Cards are picked from repos matching these. ${if (active.isEmpty()) "Add at least one." else "${active.size} selected."} Changes apply to the next digest.",
            style = MaterialTheme.typography.bodyMedium, color = Guild.onWood,
        )
        Spacer(Modifier.height(12.dp))
        TagEditor(active, topics, onAdd, onRemove)
        Spacer(Modifier.height(24.dp))
        val credit = when (avatar) {
            is AvatarStatus.Ready -> "Receptionist: Niziiro Mao. ${AvatarAssets.CREDIT}"
            is AvatarStatus.Downloading -> "Mao is on her way: ${avatar.done} of ${avatar.total} files."
            is AvatarStatus.Failed -> "Mao couldn't come in. ${avatar.reason}"
            AvatarStatus.Checking -> null
        }
        credit?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = Guild.onWoodSoft, fontStyle = FontStyle.Italic) }
        if (avatar is AvatarStatus.Failed) LinkButton("Try again", onRetryAvatar, color = Guild.gold300)
        Spacer(Modifier.height(16.dp))
    }
}
