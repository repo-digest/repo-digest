// T019 (token) + T035 (tags) / FR-030, FR-030a: setup before first use.
package app.repodigest.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.TextFieldLabelPosition
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.unit.dp

@Composable
fun TokenStep(
    dataRepo: String,
    accessExpired: Boolean,
    busy: Boolean,
    error: String?,
    contentPadding: PaddingValues,
    onSubmit: (String) -> Unit,
) {
    val token = rememberTextFieldState()
    val value = token.text.toString()
    SetupColumn(contentPadding, "Guild registration", if (accessExpired) "Access expired" else "Set up this device") {
        if (accessExpired) {
            Text("Paste a new token. Changes made meanwhile are kept and will sync.", color = Guild.gold300, style = MaterialTheme.typography.bodyMedium)
            Spacer(Modifier.height(8.dp))
        }
        Text(
            buildAnnotatedString {
                append("Paste a fine-grained token limited to ")
                withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(dataRepo) }
                append(", with Contents and Actions set to read and write.")
            },
            color = Guild.onWood, style = MaterialTheme.typography.bodyMedium,
        )
        Spacer(Modifier.height(12.dp))
        OutlinedSecureTextField(
            token, Modifier.fillMaxWidth().semantics { contentDescription = "Token" },
            label = { Text("Token") },
            // Above the field, on the wood: a floating label would sit in a notch of the border, dark on dark.
            labelPosition = TextFieldLabelPosition.Above(),
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false),
            colors = parchmentFieldColors().copy(focusedLabelColor = Guild.gold400, unfocusedLabelColor = Guild.onWoodSoft),
        )
        error?.let { Text(it, Modifier.padding(top = 8.dp), color = Guild.crimson400, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold) }
        Spacer(Modifier.height(14.dp))
        GuildButton(if (busy) "Checking…" else "Continue", { onSubmit(value.trim()) }, Modifier.fillMaxWidth(), Tone.Save, enabled = !busy && value.isNotBlank())
    }
}

@Composable
fun TagStep(active: List<String>, topics: Topics, contentPadding: PaddingValues, onAdd: (String) -> Unit, onRemove: (String) -> Unit, onDone: () -> Unit) {
    SetupColumn(contentPadding, "Choose your calling", "Your interests") {
        Text(
            "Search and pick the GitHub topics you care about, e.g. react, nestjs, typescript. Cards show which ones match.",
            color = Guild.onWood, style = MaterialTheme.typography.bodyMedium,
        )
        Spacer(Modifier.height(12.dp))
        TagEditor(active, topics, onAdd, onRemove)
        Spacer(Modifier.height(16.dp))
        GuildButton("Done", onDone, Modifier.fillMaxWidth(), Tone.Save, enabled = active.isNotEmpty())
    }
}

@Composable
private fun SetupColumn(contentPadding: PaddingValues, eyebrow: String, title: String, content: @Composable () -> Unit) {
    Column(
        Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(contentPadding).padding(horizontal = 20.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Icon(GuildIcons.Crest, null, Modifier.size(44.dp).align(Alignment.CenterHorizontally), tint = Guild.gold400)
        Spacer(Modifier.height(8.dp))
        ScreenHeader(eyebrow, title)
        Spacer(Modifier.height(12.dp))
        content()
        Spacer(Modifier.height(16.dp))
    }
}
