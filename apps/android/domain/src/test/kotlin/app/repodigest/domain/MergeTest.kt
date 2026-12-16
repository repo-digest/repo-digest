package app.repodigest.domain

import io.kotest.property.Arb
import io.kotest.property.arbitrary.boolean
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.string
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test

class MergeTest {
    @Test
    fun `note and status edited on two devices both survive (FR-017a)`() {
        val base = savedEntry(1)
        val phone = saved(base.copy(status = Lww(Status.Using, T1)))
        val laptop = saved(base.copy(note = Lww("looks good", T2)))
        val merged = mergeSaved(phone, laptop).saved.getValue("1")
        assertEquals(Status.Using, merged.status.value)
        assertEquals("looks good", merged.note.value)
    }

    @Test
    fun `a reviewed mark beats a side that never had one`() {
        val base = savedEntry(1)
        val marked = base.copy(reviewed = Lww(true, T1))
        assertEquals(true, mergeSaved(saved(base), saved(marked)).saved.getValue("1").isReviewed)
        assertEquals(true, mergeSaved(saved(marked), saved(base)).saved.getValue("1").isReviewed)
    }

    @Test
    fun `undo tombstone wins over the older swipe`() {
        val save = SwipesFile(swipes = mapOf("1" to SwipeEntry(SwipeAction.Save, T1, listOf("kotlin"), null)))
        val undo = SwipesFile(swipes = mapOf("1" to SwipeEntry(SwipeAction.None, T2, emptyList(), null)))
        assertEquals(SwipeAction.None, mergeSwipes(save, undo).swipes.getValue("1").action)
        assertEquals(SwipeAction.None, mergeSwipes(undo, save).swipes.getValue("1").action)
    }

    @Test
    fun `a removed tag stays removed after merging with an older copy (FR-023)`() {
        val added = TagEntry(TagBase(1.0, T0), Lww(false, T0))
        val removed = added.copy(removed = Lww(true, T1))
        assertTrue(mergeProfile(ProfileFile(tags = mapOf("react" to removed)), ProfileFile(tags = mapOf("react" to added))).activeTags.isEmpty())
    }

    @Test
    fun `merge is commutative and idempotent, so devices converge`() = runBlocking {
        val times = Arb.element(T0, T1, T2)
        val notes = Arb.string(0..4)
        checkAll(200, times, notes, times, Arb.boolean(), times, notes) { at1, n1, at2, r, at3, n2 ->
            val a = saved(savedEntry(1, at1, n1).copy(removed = Lww(r, at2)))
            val b = saved(savedEntry(1, at3, n2).copy(reviewed = Lww(!r, at1)))
            assertEquals(mergeSaved(a, b), mergeSaved(b, a))
            assertEquals(mergeSaved(a, b), mergeSaved(mergeSaved(a, b), b))
        }
    }
}
