package app.repodigest.domain

import kotlinx.serialization.KSerializer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File

/**
 * Every file in a local checkout of the private data repo parses and re-serialises byte for byte, so a sync
 * never rewrites a file it didn't change. Runs with `-PdataRepoClone=../../../repo-digest-data`; skipped otherwise.
 */
class DataRepoRoundTripTest {
    @TestFactory
    fun files(): List<DynamicTest> {
        val root = System.getProperty("dataRepo")?.let(::File)
        assumeTrue(root?.isDirectory == true, "no -PdataRepoClone checkout")
        val kinds: List<Pair<String, KSerializer<*>>> = listOf(
            Paths.PROFILE to ProfileFile.serializer(),
            Paths.SWIPES to SwipesFile.serializer(),
            Paths.SAVED to SavedFile.serializer(),
            Paths.STARS to StarsFile.serializer(),
            Paths.REPO_STATUS to RepoStatusFile.serializer(),
            Paths.ASSESSMENTS to AssessmentsFile.serializer(),
            Paths.LESSONS to LessonsFile.serializer(),
            Paths.LESSON_OUTCOMES to LessonOutcomesFile.serializer(),
        ) + File(root, "digests").listFiles().orEmpty().map { "digests/${it.name}" to DigestFile.serializer() }
        return kinds.filter { File(root, it.first).exists() }.map { (path, serializer) ->
            DynamicTest.dynamicTest(path) {
                val text = File(root, path).readText().replace("\r\n", "\n") // a Windows checkout adds CRs; GitHub serves LF
                @Suppress("UNCHECKED_CAST")
                val s = serializer as KSerializer<Any>
                assertEquals(text, stableStringify(s, parseFile(path, text, s) { error("missing") }))
            }
        }
    }
}
