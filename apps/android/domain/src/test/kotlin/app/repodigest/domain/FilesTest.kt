package app.repodigest.domain

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class FilesTest {
    @Test
    fun `a saved file written by the TypeScript side round-trips byte for byte`() {
        // Shape as the PWA wrote it: nulls kept, `reviewed` absent on older entries, ids hoisted numerically.
        val text = """
            {
              "saved": {
                "9": {
                  "note": {
                    "updatedAt": "2026-12-15T00:00:00.000Z",
                    "value": ""
                  },
                  "origin": "digest",
                  "removed": {
                    "updatedAt": "2026-12-15T00:00:00.000Z",
                    "value": false
                  },
                  "repo": {
                    "dependencies": [],
                    "description": null,
                    "id": 9,
                    "isArchived": false,
                    "nameWithOwner": "a/b",
                    "nodeId": "N9",
                    "primaryLanguage": null,
                    "stars": 12,
                    "topics": [
                      "x"
                    ]
                  },
                  "savedAt": "2026-12-15T00:00:00.000Z",
                  "status": {
                    "updatedAt": "2026-12-15T00:00:00.000Z",
                    "value": "to-try"
                  }
                }
              },
              "version": 1
            }
        """.trimIndent() + "\n"
        val parsed = parseFile(Paths.SAVED, text, SavedFile.serializer(), ::SavedFile)
        assertEquals(text, stableStringify(SavedFile.serializer(), parsed))
    }

    @Test
    fun `tag weights keep their JavaScript spelling`() {
        val profile = ProfileFile(tags = mapOf("react" to TagEntry(TagBase(1.0, T0), Lww(false, T0)), "vue" to TagEntry(TagBase(1.2, T0), Lww(false, T0))))
        val text = stableStringify(ProfileFile.serializer(), profile)
        assertEquals(true, "\"value\": 1\n" in text)
        assertEquals(true, "\"value\": 1.2\n" in text)
    }

    @Test
    fun `a newer file version is refused so it is never overwritten`() {
        assertThrows<UnsupportedVersionError> { parseFile(Paths.SAVED, """{"version":2,"saved":{}}""", SavedFile.serializer(), ::SavedFile) }
        assertEquals(SavedFile(), parseFile(Paths.SAVED, null, SavedFile.serializer(), ::SavedFile))
    }

    @Test
    fun `timestamps match Date#toISOString`() {
        assertEquals("2026-12-15T04:05:06.007Z", isoOf(java.time.Instant.parse("2026-12-15T04:05:06.007123Z")))
        assertEquals("2026-12-16", sgDate(java.time.Instant.parse("2026-12-15T16:00:00Z")))
    }
}
