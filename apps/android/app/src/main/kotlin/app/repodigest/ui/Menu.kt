// A "more" button with the actions that are not needed often.
package app.repodigest.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp

/** An icon that acts, on the wood wall. It has no text beside it, so it needs a label. */
@Composable
fun GuildIconButton(icon: ImageVector, label: String, onClick: () -> Unit) =
    IconButton(onClick, Modifier.size(48.dp)) { Icon(icon, label, Modifier.size(22.dp), tint = Guild.onWood) }

@Composable
fun GuildMenu(label: String, items: List<Pair<String, () -> Unit>>) {
    if (items.isEmpty()) return
    var open by remember { mutableStateOf(false) }
    Box {
        GuildIconButton(GuildIcons.More, label) { open = true }
        DropdownMenu(open, { open = false }, containerColor = Guild.parch50) {
            items.forEach { (text, onClick) ->
                DropdownMenuItem({ Text(text, color = Guild.ink, style = MaterialTheme.typography.bodyMedium) }, { open = false; onClick() })
            }
        }
    }
}
