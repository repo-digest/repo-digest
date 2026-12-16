package app.repodigest.data

import android.content.Context
import app.repodigest.domain.Iso
import app.repodigest.domain.isoOf
import java.time.Duration
import java.time.Instant
import androidx.core.content.edit

/** Wall clock with a debug-only offset so E2E tests can travel to any time. */
class AppClock(context: Context) {
    private val prefs = context.getSharedPreferences("clock", Context.MODE_PRIVATE)

    @Volatile private var offset: Duration = Duration.ofMillis(prefs.getLong(KEY, 0))

    fun now(): Instant = Instant.now().plus(offset)

    /** Travel so that now() reads `to`; null returns to real time. */
    fun travel(to: Instant?) {
        offset = if (to == null) Duration.ZERO else Duration.between(Instant.now(), to)
        prefs.edit { putLong(KEY, offset.toMillis()) }
    }

    private var lastIso: Iso = ""

    /** Strictly increasing timestamps on this device, so two quick edits never tie (FR-017a). */
    @Synchronized
    fun nowIso(): Iso {
        var iso = isoOf(now())
        if (iso <= lastIso) iso = isoOf(Instant.parse(lastIso).plusMillis(1))
        lastIso = iso
        return iso
    }

    private companion object {
        const val KEY = "offset"
    }
}
