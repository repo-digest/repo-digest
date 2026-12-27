// FR-021e: add a repo to the saved list by pasting its GitHub URL.
package app.repodigest.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import app.repodigest.domain.parseRepoUrl

/** `error` is what went wrong with the last lookup; `onEdit` clears it once the text changes. */
@Composable
fun AddRepo(busy: Boolean, error: String?, readClipboard: () -> String?, onEdit: () -> Unit, onAdd: (String) -> Unit, onCancel: () -> Unit) {
    var text by rememberSaveable { mutableStateOf("") }
    val keyboard = LocalSoftwareKeyboardController.current
    val name = parseRepoUrl(text)
    val edit = { value: String -> text = value; onEdit() }
    val submit = {
        if (name != null && !busy) {
            keyboard?.hide()
            onAdd(name)
        }
    }
    Parchment(Modifier.fillMaxWidth().semantics { contentDescription = "Add a repo" }) {
        Text("Paste a link to any public GitHub repo.", style = MaterialTheme.typography.bodyMedium, color = Guild.ink)
        LinkButton("Paste from clipboard", { readClipboard()?.let { edit(it.trim()) } }, enabled = !busy)
        OutlinedTextField(
            text, edit, Modifier.fillMaxWidth().semantics { contentDescription = "GitHub URL" },
            placeholder = { Text("github.com/owner/name") }, readOnly = busy, singleLine = true,
            keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { submit() }),
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        val problem = error ?: "That isn't a link to a GitHub repo.".takeIf { text.isNotBlank() && name == null }
        problem?.let {
            Text(
                it, Modifier.padding(top = 6.dp).semantics { liveRegion = LiveRegionMode.Polite },
                style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold,
                color = if (error != null) Guild.crimson600 else Guild.inkSoft,
            )
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            GuildButton("Cancel", onCancel, Modifier.weight(1f))
            GuildButton(if (busy) "Looking…" else "Add to saved", submit, Modifier.weight(1.4f), Tone.Gold, enabled = name != null && !busy)
        }
    }
}
