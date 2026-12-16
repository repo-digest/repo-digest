package app.repodigest.domain

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class SavedTest {
    @Test
    fun `an edit that changes nothing writes nothing`() {
        val file = saved(savedEntry(1, note = "hi"))
        assertNull(editSaved(file, mapOf("1" to SavedEdit(note = "  hi  ", status = Status.ToTry, reviewed = false)), T1))
        assertNull(editSaved(file, mapOf("99" to SavedEdit(note = "x")), T1))
    }

    @Test
    fun `only the changed field gets a new timestamp`() {
        val edited = editSaved(saved(savedEntry(1)), mapOf("1" to SavedEdit(note = "x", status = Status.ToTry)), T1)!!.saved.getValue("1")
        assertEquals(Lww("x", T1), edited.note)
        assertEquals(T0, edited.status.updatedAt)
    }

    @Test
    fun `removing a digest save records a skip with its tags, and undo restores the save (FR-019a)`() {
        val swipe = SwipeEntry(SwipeAction.Save, T0, listOf("kotlin"), null)
        val state = SavedState(saved(savedEntry(1)), SwipesFile(swipes = mapOf("1" to swipe)))
        val removal = removeSaved(state, 1, 40, T1)!!
        assertEquals(true, removal.state.saved.saved.getValue("1").removed.value)
        assertEquals(SwipeEntry(SwipeAction.Skip, T1, listOf("kotlin"), 40), removal.state.swipes.swipes.getValue("1"))
        assertNull(removeSaved(removal.state, 1, 40, T2))

        val restored = restoreSaved(removal.state, 1, removal.previousSwipe, T2)!!
        assertEquals(false, restored.saved.saved.getValue("1").removed.value)
        assertEquals(swipe.copy(at = T2), restored.swipes.swipes.getValue("1"))
    }

    @Test
    fun `gain at removal uses the latest snapshot`() {
        val stars = StarsFile(repos = mapOf("1" to StarHistory("N1", listOf(StarPoint("2026-12-08", 100), StarPoint("2026-12-15", 170)))))
        assertEquals(70, gainAtRemoval(stars, 1, 50, "2026-12-20"))
        assertEquals(0, gainAtRemoval(null, 1, 50, "2026-12-20"))
    }
}
