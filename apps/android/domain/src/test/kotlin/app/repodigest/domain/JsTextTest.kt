package app.repodigest.domain

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import java.io.File

/**
 * `\s`, `\b`, `\w`, `\d` and `trim()` cover other characters on Android than in JavaScript, so the two apps would disagree.
 * These tests run on the JVM, where the patterns differ again, so the shared fixtures cannot show it.
 */
class JsTextTest {
    @Test
    fun `the rules use the patterns and the trim of JsText`() {
        val files = File("src/main/kotlin").walk().filter { it.extension == "kt" }.toList()
        assertTrue(files.any { it.name == "JsText.kt" }, "the sources are not where this test looks")
        val unsafe = files.flatMap { file ->
            file.readLines().map { it.trim() }.filterNot { COMMENT_OR_JSON_ESCAPE.containsMatchIn(it) }
                .filter { SHORTHAND_CLASS.containsMatchIn(it) || KOTLIN_SPACE.containsMatchIn(it) }
                .map { "${file.name}: $it" }
        }
        assertEquals(emptyList<String>(), unsafe)
    }

    private companion object {
        val SHORTHAND_CLASS = Regex("""\\[sSbBwWdD]""")
        val KOTLIN_SPACE = Regex("""\b(trim|trimStart|trimEnd|isBlank|isNotBlank|isWhitespace)\b""")

        /** A comment line, or a branch in JsJson.kt that writes one character's escape. */
        val COMMENT_OR_JSON_ESCAPE = Regex("""^(//|/\*|\*|c == ')""")
    }
}
