package app.repodigest.domain

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class BoardTest {
    private val digest = DigestFile(
        date = "2026-12-15", generatedAt = T0,
        cards = listOf(card(1), card(2)),
        extraCards = (3L..14L).map { card(it, tags = if (it > 12) emptyList() else listOf("kotlin")) },
        failedSources = emptyList(),
    )

    @Test
    fun `swiped cards leave the board, undone ones come back`() {
        val swipes = SwipesFile(swipes = mapOf(
            "1" to SwipeEntry(SwipeAction.Save, T0, emptyList(), null),
            "2" to SwipeEntry(SwipeAction.None, T1, emptyList(), null),
        ))
        assertEquals(listOf(2L), board(digest, swipes, 0).unswiped.map { it.repo.id })
    }

    @Test
    fun `extra batches are offered ten at a time and say when they're outside your tags (FR-005b)`() {
        val first = board(digest, SwipesFile(), 0)
        assertEquals("Show 10 more", first.moreLabel)
        val second = board(digest, SwipesFile(), 10)
        assertEquals(12, second.unswiped.size)
        assertEquals("Show 2 more outside your tags", second.moreLabel)
        assertNull(board(digest, SwipesFile(), 12).moreLabel)
    }

    @Test
    fun `gain label shows the basis, or the source signal when unknown`() {
        assertEquals("+1,234 stars / 7 d", gainLabel(StarGain(1234, 7), emptyList()))
        assertEquals("-5 stars / 7 d (from 3 d)", gainLabel(StarGain(-5, 3), emptyList()))
        assertEquals("#4 on GitHub Trending", gainLabel(null, card(4).sightings))
        assertEquals("New", gainLabel(null, emptyList()))
    }

    @Test
    fun `quest rank comes from the weekly gain`() {
        assertEquals(Rank.S, questRank(StarGain(3000, 7)))
        assertEquals(Rank.A, questRank(StarGain(1000, 7)))
        assertEquals(Rank.D, questRank(StarGain(-10, 7)))
        assertNull(questRank(null))
    }

    @Test
    fun `the receptionist's line is seeded, and each variant gets picked over a run of days`() {
        val variants = Lines.poke()
        val picks = (1..200).map { pickLine(variants, addDays("2026-01-01", it.toLong()), 1) }
        assertEquals(variants.toSet(), picks.toSet())
        assertEquals(pickLine(variants, "2026-12-15", 3), pickLine(variants, "2026-12-15", 3))
    }
}
