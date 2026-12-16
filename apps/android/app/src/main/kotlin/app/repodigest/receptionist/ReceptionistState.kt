package app.repodigest.receptionist

import android.content.Context
import app.repodigest.data.AppClock
import app.repodigest.domain.Line
import app.repodigest.domain.Mood
import app.repodigest.domain.pickLine
import app.repodigest.domain.sgDate
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import androidx.core.content.edit

/** A spoken line; `id` increments with every line, so the same text said twice still replays. */
data class SpokenLine(val id: Int, val text: String, val mood: Mood)

/** The receptionist's current line and whether she's tucked away. */
class ReceptionistState(context: Context, private val clock: AppClock) {
    private val prefs = context.getSharedPreferences("receptionist", Context.MODE_PRIVATE)
    private val _line = MutableStateFlow(SpokenLine(0, "Welcome to the guild hall!", Mood.Smile))
    val line: StateFlow<SpokenLine> = _line.asStateFlow()
    private val _minimized = MutableStateFlow(prefs.getBoolean(MINIMIZED, false))
    val minimized: StateFlow<Boolean> = _minimized.asStateFlow()

    /** Say one of the variants, picked by the seeded RNG. */
    fun say(variants: List<Line>) {
        _line.update { current ->
            val id = current.id + 1
            val line = pickLine(variants, sgDate(clock.now()), id) ?: return@update current
            SpokenLine(id, line.text, line.mood)
        }
    }

    fun setMinimized(minimized: Boolean) {
        prefs.edit { putBoolean(MINIMIZED, minimized) }
        _minimized.value = minimized
    }

    private companion object {
        const val MINIMIZED = "minimized"
    }
}
