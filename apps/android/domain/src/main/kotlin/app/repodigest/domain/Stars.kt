package app.repodigest.domain

import kotlin.math.roundToLong

/** JavaScript's Math.round: halves round up, toward +infinity. */
internal fun jsRound(x: Double): Long = Math.floor(x + 0.5).roundToLong()

/** R10: the one star-gain function. Gain over the record closest to 7 days ago, scaled to 7 days. */
fun starGain(history: List<StarPoint>, today: DigestDate, starsToday: Long): StarGain? {
    val windowStart = addDays(today, -7)
    val windowEnd = addDays(today, -1)
    val base = history.filter { it.date in windowStart..windowEnd }.minByOrNull { it.date } ?: return null
    val basisDays = daysBetween(base.date, today)
    return StarGain(jsRound((starsToday - base.stars) * 7.0 / basisDays), basisDays.toInt())
}

/** Unknown gain counts as 0 everywhere except display. */
fun gainValue(gain: StarGain?): Long = gain?.value ?: 0

/** FR-021b: current stars and the daily trend of a saved repo. */
data class StarTrend(
    /** Latest snapshot, or the count at save time when there is no snapshot yet. */
    val stars: Long,
    /** Stars per day between the two latest snapshots; null with fewer than two. */
    val perDay: Long?,
)

fun starTrend(history: List<StarPoint>?, starsAtSave: Long): StarTrend {
    val points = history.orEmpty().sortedBy { it.date }
    val last = points.lastOrNull() ?: return StarTrend(starsAtSave, null)
    val prev = points.getOrNull(points.size - 2) ?: return StarTrend(last.stars, null)
    val days = daysBetween(prev.date, last.date)
    return StarTrend(last.stars, if (days > 0) jsRound((last.stars - prev.stars).toDouble() / days) else null)
}

/** A guild quest rank for a card, read from its weekly star gain. Purely visual; unknown gain has no rank. */
enum class Rank(val minWeekly: Double) { S(3000.0), A(1000.0), B(300.0), C(100.0), D(Double.NEGATIVE_INFINITY) }

fun questRank(gain: StarGain?): Rank? {
    gain ?: return null
    val weekly = gain.value * 7.0 / gain.basisDays
    return Rank.entries.first { weekly >= it.minWeekly }
}
