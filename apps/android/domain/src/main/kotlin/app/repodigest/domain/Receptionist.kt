// What the guild receptionist says in each situation. Rule-based: every line is written here, and which
// variant she says comes from a seeded RNG, never an unseeded one: the same day and the same sequence of
// events always produce the same words.
//
// Lines never repeat text the screens show, tag names or repo names, so they can't be mistaken for page
// content, by people or by text queries in tests.
package app.repodigest.domain

enum class Mood { Smile, Happy, Surprised, Worried, Wink }

data class Line(val text: String, val mood: Mood)

private fun plural(n: Int, one: String, many: String) = "$n ${if (n == 1) one else many}"

private fun timeOfDay(hour: Int) = when {
    hour < 5 -> "You’re up late"
    hour < 12 -> "Good morning"
    hour < 18 -> "Good afternoon"
    else -> "Good evening"
}

/** A remark about the quest at the top of the board, for notable ones only. */
fun teaser(card: Card?): Line? {
    card ?: return null
    if (card.isWildcard) return Line("Ooh, the next one is a wildcard from outside your charter. Feeling adventurous?", Mood.Wink)
    return when (questRank(card.gain)) {
        Rank.S -> Line("Oh! The next posting is S-rank. The whole hall has been whispering about it!", Mood.Surprised)
        Rank.A -> Line("The next one is A-rank. Not for the faint of heart, but the bounty is generous.", Mood.Happy)
        else -> null
    }
}

/** Two remarks become one line; the more expressive mood wins. */
private fun join(first: Line, second: Line?) = if (second == null) first else Line("${first.text} ${second.text}", second.mood)

object Lines {
    fun greet(left: Int, isToday: Boolean, top: Card?, hour: Int): List<Line> {
        val hello = timeOfDay(hour)
        val base = if (isToday) listOf(
            Line("$hello, adventurer! ${plural(left, "quest is", "quests are")} posted on the board.", Mood.Happy),
            Line("$hello! Fresh postings, $left of them, still warm from the printing press.", Mood.Smile),
        ) else listOf(
            Line("$hello! Today’s courier is late, so these are yesterday’s ${plural(left, "posting", "postings")}.", Mood.Worried),
        )
        return base.map { join(it, teaser(top)) }
    }

    fun boardEmpty(hasMore: Boolean): List<Line> = if (hasMore) listOf(
        Line("Board cleared, nicely done! I can fetch more postings from the back room if you like.", Mood.Happy),
    ) else listOf(
        Line("That’s every posting for today. Come back tomorrow and I’ll have new ones pinned up.", Mood.Happy),
        Line("The board is bare! Go rest those boots, adventurer. New postings arrive at dawn.", Mood.Wink),
    )

    fun noDigest() = listOf(Line("The courier hasn’t arrived yet. The first postings come in around dawn, Singapore time.", Mood.Worried))

    fun chose(save: Boolean, next: Card?, hasMore: Boolean): List<Line> {
        val reactions = if (save) listOf(
            Line("Filed in your treasure ledger!", Mood.Happy),
            Line("Good eye. I’ll keep that one safe for you.", Mood.Smile),
            Line("Stamped and saved!", Mood.Happy),
        ) else listOf(
            Line("Passing on that one? Noted.", Mood.Smile),
            Line("Not every quest is worth the boots.", Mood.Wink),
            Line("Back on the pile it goes.", Mood.Smile),
        )
        return reactions.map { join(it, if (next == null) boardEmpty(hasMore).first() else teaser(next)) }
    }

    fun undo() = listOf(
        Line("Changed your mind? I un-stamped it for you.", Mood.Wink),
        Line("No harm done, it’s back on the board.", Mood.Smile),
    )

    fun more(count: Int) = listOf(Line("I found ${plural(count, "more posting", "more postings")} in the back room. Happy hunting!", Mood.Happy))

    fun saved(total: Int, unreviewed: Int): List<Line> = when {
        total == 0 -> listOf(Line("Your ledger is empty. Save a quest from the board and I’ll record it here.", Mood.Smile))
        unreviewed == 0 -> listOf(Line("Every treasure in your ledger has been appraised. Impeccable bookkeeping!", Mood.Happy))
        else -> listOf(
            Line("${plural(unreviewed, "treasure still needs", "treasures still need")} appraising. Copy them for the scholars when you’re ready.", Mood.Smile),
            Line("Your ledger holds ${plural(total, "treasure", "treasures")}, and $unreviewed awaiting appraisal.", Mood.Smile),
        )
    }

    fun lessons(total: Int, open: Int): List<Line> = when {
        total == 0 -> listOf(Line("No field notes yet. The scholars write some down whenever they appraise a treasure.", Mood.Smile))
        open == 0 -> listOf(Line("Every field note has been put to the test. The scholars are impressed!", Mood.Happy))
        else -> listOf(
            Line("${plural(open, "field note is", "field notes are")} still hearsay. Pick a few and put them to the test.", Mood.Smile),
            Line("Wisdom from other halls is only a rumor until it works in ours.", Mood.Wink),
        )
    }

    fun tags(count: Int) = listOf(
        Line("Your charter lists ${plural(count, "calling", "callings")}. I sort the board by them every dawn.", Mood.Smile),
        Line("Add a calling and tomorrow’s board will reflect it. Remove one and I’ll stop posting it.", Mood.Smile),
    )

    fun setupToken(expired: Boolean) = if (expired) listOf(
        Line("Your guild seal has expired. Present a new one and I’ll restore your records, nothing is lost.", Mood.Worried),
    ) else listOf(
        Line("Welcome to the Adventurers’ Guild! I just need your guild seal, the token, to register you.", Mood.Happy),
    )

    fun setupTags() = listOf(Line("Seal accepted! Now, what kind of quests call to you? Pick a few topics and I’ll sort the board.", Mood.Happy))

    fun offline() = listOf(Line("The roads are closed, we’re offline. I’ll keep your records safe until they open.", Mood.Worried))

    fun syncFailed() = listOf(Line("The messenger hawk came back empty-handed. I’ll try sending your records again soon.", Mood.Worried))

    fun poke() = listOf(
        Line("Yes? Anything I can help you with?", Mood.Smile),
        Line("Hehe, that tickles!", Mood.Happy),
        Line("I’m on duty, you know!", Mood.Wink),
        Line("Eek! Oh, it’s just you.", Mood.Surprised),
        Line("Rumor has it the best quests go to those who check in daily.", Mood.Wink),
    )
}

/** FNV-1a over UTF-16 code units: a stable 32-bit hash of a string, to seed the RNG. */
fun fnv1a(text: String): Int {
    var h = 0x811c9dc5.toInt()
    for (c in text) {
        h = h xor c.code
        h *= 0x01000193
    }
    return h
}

/** mulberry32: a small seeded PRNG returning doubles in [0, 1), identical to the TypeScript one. */
class Mulberry32(seed: Int) {
    private var a = seed

    fun next(): Double {
        a += 0x6d2b79f5
        var t = a
        t = (t xor (t ushr 15)) * (t or 1)
        t = t xor (t + (t xor (t ushr 7)) * (t or 61))
        return ((t xor (t ushr 14)).toLong() and 0xffffffffL) / 4294967296.0
    }
}

/** Which variant to say: seeded by the day, the line's sequence number and the first variant's text. */
fun pickLine(variants: List<Line>, day: DigestDate, id: Int): Line? {
    if (variants.isEmpty()) return null
    val random = Mulberry32(fnv1a("$day|$id|${variants[0].text}"))
    return variants[(random.next() * variants.size).toInt()]
}
