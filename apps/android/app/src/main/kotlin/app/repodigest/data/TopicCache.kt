package app.repodigest.data

import android.content.Context
import androidx.core.content.edit

/** GitHub search allows ~30 requests a minute, so what we learn about topics is kept between visits. */
class TopicCache(context: Context, private val now: () -> Long) {
    private val prefs = context.getSharedPreferences("topic-exists", Context.MODE_PRIVATE)

    fun get(tag: String): Boolean? {
        val raw = prefs.getString(tag, null) ?: return null
        val parts = raw.split('@')
        val exists = parts[0] == "1"
        val at = parts.getOrNull(1)?.toLongOrNull() ?: return null
        val ttl = if (exists) FOUND_TTL else MISSING_TTL
        return if (now() - at < ttl) exists else null
    }

    fun set(tag: String, exists: Boolean) {
        prefs.edit { putString(tag, "${if (exists) 1 else 0}@${now()}") }
    }

    private companion object {
        const val DAY = 86_400_000L
        const val FOUND_TTL = 30 * DAY
        const val MISSING_TTL = DAY // a new topic can appear, so "missing" is rechecked sooner
    }
}
