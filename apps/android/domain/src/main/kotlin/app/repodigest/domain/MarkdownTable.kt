// Reads the Markdown tables that a chat returns, for Verdicts.kt and Lessons.kt.
package app.repodigest.domain

private val RULE_CELL = Regex("^:?-{2,}:?$")

// Paired and around whole words only, because paths hold single ones: ~/.claude, pre_commit.sh, src/*.ts.
private val EMPHASIS = listOf("\\*\\*", "(?<!\\*)\\*(?!\\*)", "__", "(?<!_)_(?!_)", "~~").map { mark ->
    Regex("(?<![A-Za-z0-9/])$mark(?!$JS_SPACE)([^\n]+?)(?<!$JS_SPACE)$mark(?!\\.?[A-Za-z0-9])")
}

/** Strip the inline Markdown a chat tends to put in table cells. The text of a code span stays as it is. */
internal fun plain(cell: String): String {
    val code = ArrayDeque<String>()
    var text = cell
        .replace(Regex("""\[([^\]]*)\]\([^)]*\)"""), "$1")
        .replace(Regex("`([^`]*)`")) { code.addLast(it.groupValues[1]); "\u0000" }
    for (mark in EMPHASIS) text = text.replace(mark, "$1")
    return text
        .replace(Regex("\u0000")) { code.removeFirstOrNull().orEmpty() }
        .replace("`", "")
        .replace("\\|", "|")
        .replace(Regex("<br$JS_SPACE*/?>", RegexOption.IGNORE_CASE), " ")
        .replace(Regex("$JS_SPACE+"), " ")
        .jsTrim()
}

/** Split a Markdown table row on unescaped pipes. Null for lines that are not table rows. */
internal fun cells(line: String): List<String>? {
    val trimmed = line.jsTrim()
    if ('|' !in trimmed) return null
    val parts = trimmed.split(Regex("""(?<!\\)\|""")).toMutableList()
    if (trimmed.startsWith("|")) parts.removeAt(0)
    if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) parts.removeAt(parts.size - 1)
    return parts.map { it.jsTrim() }
}

internal fun isRule(row: List<String>): Boolean = row.all { RULE_CELL.matches(it) }
