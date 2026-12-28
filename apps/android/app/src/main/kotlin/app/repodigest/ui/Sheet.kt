// A parchment sheet that rises over the screen for one task. Modal, so the screen behind it waits.
package app.repodigest.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

/** `onClose` also answers the back gesture, a drag down and a tap outside. The buttons stay in view while the content scrolls. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuildSheet(title: String, onClose: () -> Unit, buttons: @Composable RowScope.() -> Unit, content: @Composable ColumnScope.() -> Unit) {
    ModalBottomSheet(
        onDismissRequest = onClose,
        sheetState = rememberBottomSheetState(SheetValue.Hidden, setOf(SheetValue.Hidden, SheetValue.Expanded)),
        shape = RoundedCornerShape(topStart = 12.dp, topEnd = 12.dp),
        containerColor = Guild.parch50, contentColor = Guild.ink, dragHandle = null,
    ) {
        HorizontalDivider(thickness = 3.dp, color = Guild.gold500)
        Column(Modifier.imePadding()) {
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(start = 18.dp, end = 18.dp, top = 16.dp)) {
                Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge, color = Guild.ink)
                Spacer(Modifier.height(6.dp))
                content()
                Spacer(Modifier.height(10.dp))
            }
            HorizontalDivider(color = Guild.parch300)
            Column(Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 12.dp)) { ButtonRow(buttons) }
        }
    }
}
