package app.repodigest.domain

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test

class AssessmentTest {
    private fun run(id: String, at: Iso, vararg verdicts: Pair<Long, Verdict>) = AssessmentRun(
        id, at, Rules.Work, "Verify", verdicts.map { (repo, v) -> AssessedRepo("acme/repo$repo", "c$repo", v, "Because $id") },
    )

    private val saved = saved(savedEntry(1), savedEntry(2, note = "mine"))
    private val first = run("10", T1, 1L to Verdict.Trial)
    private val second = run("11", T2, 2L to Verdict.Watch)
    private val both = run("12", T2, 1L to Verdict.Skip, 2L to Verdict.Watch)
    private val file = AssessmentsFile(runs = listOf(first, second))

    @Test
    fun `the newest run comes first, and each waits until it is handled`() {
        assertEquals(second, waitingRun(file, null, emptyList(), saved))
        assertEquals(first, waitingRun(file, null, listOf(second.key), saved))
        assertEquals(second, waitingRun(file, null, listOf(first.key), saved))
        assertNull(waitingRun(file, null, listOf(first.key, second.key), saved))
        // Repeated on GitHub: the same id with new verdicts.
        assertEquals(second, waitingRun(file, null, listOf(first.key, "11@$T1"), saved))
        // A time from an older app version covers every run up to it.
        assertEquals(second, waitingRun(file, T1, emptyList(), saved))
        assertNull(waitingRun(file, T1, listOf(second.key), saved))
        assertNull(waitingRun(file, T2, emptyList(), saved))
        assertNull(waitingRun(null, null, emptyList(), saved))
    }

    @Test
    fun `a run that another device applied is not waiting`() {
        val applied = editSaved(saved, second.plan(saved).edits, T2)!!
        assertNull(waitingRun(AssessmentsFile(runs = listOf(second)), null, emptyList(), applied))
    }

    @Test
    fun `a verdict on a repo that a later run judged again is not offered`() {
        assertEquals(both, waitingRun(AssessmentsFile(runs = listOf(first, both)), null, emptyList(), saved))
        val older = run("9", T1, 1L to Verdict.Trial, 2L to Verdict.Adopt)
        val redone = AssessmentsFile(runs = listOf(older, second))
        assertEquals(listOf("acme/repo1"), waitingRun(redone, null, listOf(second.key), saved)?.verdicts?.map { it.name })
        // Also not on a device that never handled a run, after another one applied both.
        val applied = editSaved(saved, first.plan(saved).edits + both.plan(saved).edits, T2)!!
        assertNull(waitingRun(AssessmentsFile(runs = listOf(first, both)), null, emptyList(), applied))
    }

    @Test
    fun `a run for repos that left the list is not waiting`() {
        assertNull(waitingRun(AssessmentsFile(runs = listOf(run("12", T2, 9L to Verdict.Adopt))), null, emptyList(), saved))
    }

    @Test
    fun `applying keeps the user's note and drops a Skip`() {
        val edits = both.plan(saved).edits
        assertEquals("Verdict: Watch - Because 12\nmine", edits.getValue("2").note)
        assertEquals(Status.Dropped, edits.getValue("1").status)
    }

    @Test
    fun `runs_json reads and writes byte for byte what check_mjs writes`() {
        val text = """
            {
              "runs": [
                {
                  "finishedAt": "$T1",
                  "handoff": "Verify",
                  "id": "10",
                  "rules": "work",
                  "verdicts": [
                    {
                      "commit": "c1",
                      "name": "acme/repo1",
                      "reason": "Because 10",
                      "verdict": "Trial"
                    }
                  ]
                }
              ],
              "version": 1
            }
        """.trimIndent() + "\n"
        val parsed = parseFile(Paths.ASSESSMENTS, text, AssessmentsFile.serializer(), ::AssessmentsFile)
        assertEquals(AssessmentsFile(runs = listOf(first)), parsed)
        assertEquals(text, stableStringify(AssessmentsFile.serializer(), parsed))
    }
}
