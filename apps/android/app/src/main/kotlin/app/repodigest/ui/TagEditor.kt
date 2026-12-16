// Tag picker with GitHub topic typeahead, plus the chosen tags as removable chips. Only real GitHub topics
// (or wildcard patterns) can be added, so a typo can't silently produce a tag that never matches.
package app.repodigest.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import app.repodigest.data.GitHubError
import app.repodigest.data.TopicHit
import app.repodigest.domain.isValidWildcard
import app.repodigest.domain.isWildcard
import app.repodigest.domain.normalise
import kotlinx.coroutines.delay
import androidx.compose.runtime.mutableIntStateOf

/** How the tag editor reaches GitHub; a fake in screenshot tests. */
interface Topics {
    suspend fun search(query: String): List<TopicHit>
    suspend fun exists(tag: String): Boolean

    /** Cached answer to exists(), or null when it isn't known (or is stale). */
    fun cached(tag: String): Boolean?
    fun remember(tag: String, exists: Boolean)
}

private const val DEBOUNCE_MS = 400L
private const val MIN_QUERY = 2

private sealed interface SearchResult {
    data class Hits(val hits: List<TopicHit>) : SearchResult
    data class Failed(val message: String) : SearchResult
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TagEditor(active: List<String>, topics: Topics, onAdd: (String) -> Unit, onRemove: (String) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    val results = remember { mutableStateMapOf<String, SearchResult>() }
    val trimmed = query.trim()
    LaunchedEffect(trimmed) {
        if (trimmed.length < MIN_QUERY || trimmed in results) return@LaunchedEffect
        delay(DEBOUNCE_MS)
        results[trimmed] = try {
            SearchResult.Hits(topics.search(trimmed))
        } catch (e: Exception) {
            if (e is kotlinx.coroutines.CancellationException) throw e
            android.util.Log.w("RepoDigest", "topic search failed for '$trimmed'", e)
            SearchResult.Failed(
                if (e is GitHubError && (e.status == 403 || e.status == 429)) "GitHub search rate limit reached. Try again in a minute."
                else "Could not search GitHub topics.",
            )
        }
    }
    val unknown = rememberUnknownTags(active, topics)
    val current = results[trimmed]
    val choices = (current as? SearchResult.Hits)?.hits.orEmpty().filter { normalise(it.name) !in active }
    val pattern = normalise(query).takeIf { isValidWildcard(it) && it !in active }
    val pick = { name: String ->
        if (!isWildcard(normalise(name))) topics.remember(normalise(name), true)
        onAdd(name)
        query = ""
    }

    Column {
        OutlinedTextField(
            query, { query = it }, Modifier.fillMaxWidth().semantics { contentDescription = "Search topics" },
            placeholder = { Text("Search topics, e.g. react or nest*") }, singleLine = true,
            keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Done),
            keyboardActions = KeyboardActions(onDone = { (pattern ?: choices.firstOrNull()?.name)?.let(pick) }),
            textStyle = MaterialTheme.typography.bodyLarge.copy(color = Guild.ink),
            colors = parchmentFieldColors(),
        )
        if (trimmed.isNotEmpty()) {
            Parchment(Modifier.fillMaxWidth().padding(top = 4.dp).semantics { contentDescription = "Matching topics" }, padding = androidx.compose.foundation.layout.PaddingValues(vertical = 4.dp)) {
                pattern?.let { Option("Add pattern $it", "Matches every topic, language or dependency of that shape") { pick(it) } }
                choices.forEachIndexed { i, hit ->
                    if (i > 0 || pattern != null) HorizontalDivider(color = Guild.parchEdge.copy(alpha = 0.3f))
                    Option(hit.name, hit.description) { pick(hit.name) }
                }
                if (choices.isEmpty() && pattern == null) {
                    Text(
                        when {
                            trimmed.length < MIN_QUERY -> "Keep typing…"
                            current == null -> "Searching…"
                            current is SearchResult.Failed -> current.message
                            else -> "No matching topics."
                        },
                        Modifier.padding(horizontal = 14.dp, vertical = 10.dp), style = MaterialTheme.typography.bodyMedium, color = Guild.inkSoft,
                    )
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        FlowRow(Modifier.semantics { contentDescription = "Your tags" }, horizontalArrangement = Gap, verticalArrangement = Gap) {
            active.forEach { name ->
                val isUnknown = name in unknown
                GuildChip(
                    if (isUnknown) "⚠ $name" else name,
                    Modifier.semantics { if (isUnknown) contentDescription = "Unverified tag $name: no GitHub repo uses this topic, so it will never match" },
                    kind = if (isUnknown) ChipKind.Unknown else ChipKind.Tag,
                    onWood = true,
                ) {
                    IconButton({ onRemove(name) }, Modifier.size(36.dp).semantics { contentDescription = "Remove $name" }) {
                        Icon(GuildIcons.Close, null, Modifier.size(14.dp), tint = Guild.crimson600)
                    }
                }
            }
        }
    }
}

@Composable
private fun Option(title: String, detail: String?, onClick: () -> Unit) {
    Column(Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 8.dp)) {
        Text(title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = Guild.ink)
        if (!detail.isNullOrBlank()) Text(detail, style = MaterialTheme.typography.bodySmall, color = Guild.inkSoft, maxLines = 2)
    }
}

/**
 * Tags with no matching GitHub topic (typos, or tags added before the picker existed). Checks run one at a
 * time, are cached, and stop at the first failure (e.g. a rate limit), so a tag we couldn't check is never flagged.
 */
@Composable
private fun rememberUnknownTags(tags: List<String>, topics: Topics): Set<String> {
    var version by remember { mutableIntStateOf(0) }
    val pending = tags.filter { topics.cached(it) == null }
    LaunchedEffect(pending) {
        for (tag in pending) {
            try {
                topics.remember(tag, topics.exists(tag))
                version++
            } catch (e: Exception) {
                if (e is kotlinx.coroutines.CancellationException) throw e
                android.util.Log.w("RepoDigest", "topic check failed for '$tag'", e)
                return@LaunchedEffect
            }
        }
    }
    @Suppress("UNUSED_EXPRESSION") version // re-read the cache after each check lands
    return tags.filter { topics.cached(it) == false }.toSet()
}
