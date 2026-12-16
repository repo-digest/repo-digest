// T038 / FR-005b, FR-016, FR-018: what the quest board shows from the latest digest and this device's swipes.
package app.repodigest.domain

data class Board(
    /** Cards still to decide on: the digest's, then the extra batches this device revealed. */
    val unswiped: List<Card>,
    /** The next extra batch on offer once the board is clear. */
    val next: List<Card>,
) {
    /** Label for revealing the next batch; null when there is none. */
    val moreLabel: String?
        get() = when {
            next.isEmpty() -> null
            next.any { it.matchedTags.isNotEmpty() } -> "Show ${next.size} more"
            else -> "Show ${next.size} more outside your tags"
        }
}

fun board(digest: DigestFile, swipes: SwipesFile, revealedExtra: Int): Board {
    val extra = digest.extraCards.orEmpty()
    val shown = revealedExtra.coerceIn(0, extra.size)
    val unswiped = (digest.cards + extra.take(shown)).filter {
        val action = swipes.swipes[it.repo.id.toString()]?.action
        action != SwipeAction.Save && action != SwipeAction.Skip
    }
    return Board(unswiped, extra.drop(shown).take(BATCH_SIZE))
}

/** R10 display rule: gain over 7 days, scaled gain with its basis, or the first source signal when unknown. */
fun gainLabel(gain: StarGain?, sightings: List<Sighting>): String {
    if (gain == null) return sightings.firstOrNull()?.let(::signalText) ?: "New"
    val sign = if (gain.value >= 0) "+" else ""
    val base = "$sign${"%,d".format(java.util.Locale.US, gain.value)} stars / 7 d"
    return if (gain.basisDays == 7) base else "$base (from ${gain.basisDays} d)"
}

fun signalText(s: Sighting): String {
    val value = s.signal.value.content
    return when (s.signal.kind) {
        SignalKind.StarsToday -> "$value stars today on ${s.source.label}"
        SignalKind.Rank -> "#$value on ${s.source.label}"
        SignalKind.Points -> "$value points on ${s.source.label}"
        SignalKind.Tag -> "Topic: $value"
    }
}
