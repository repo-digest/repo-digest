// What JavaScript's \s, \b, \w and trim() cover. Kotlin's own differ, and differ again between Android and the JVM,
// so a rule that mirrors libs/domain uses these. JsTextTest rejects the others.
package app.repodigest.domain

internal const val JS_SPACE = """[\t-\r\p{Z}\uFEFF]"""
internal const val WORD_START = "(?<![A-Za-z0-9_])"
internal const val WORD_END = "(?![A-Za-z0-9_])"

// Not `$`, which also matches before a line end that JavaScript does not count as one.
private val OUTER_SPACE = Regex("^$JS_SPACE+|$JS_SPACE+\\z")

internal fun String.jsTrim(): String = replace(OUTER_SPACE, "")
