// R9 / FR-012: tag normalisation, wildcard patterns and matching.
package app.repodigest.domain

/** Lowercase; runs of whitespace or underscores become "-". */
fun normalise(text: String): String = text.jsTrim().lowercase().replace(Regex("(?:$JS_SPACE|_)+"), "-")

/** A tag containing `*` is a wildcard pattern, e.g. `nest*` or `*-agent`. */
fun isWildcard(tag: String): Boolean = '*' in tag

/** A wildcard needs at least two literal characters, so `*` alone can't match everything. */
fun isValidWildcard(tag: String): Boolean = isWildcard(tag) && tag.replace("*", "").length >= 2

fun wildcardToRegex(pattern: String): Regex = Regex(pattern.split('*').joinToString(".*", "^", "$") { Regex.escape(it) })

/** The longest literal run of a wildcard, usable as a GitHub topic search term. */
fun wildcardSearchTerm(pattern: String): String = pattern.split('*').fold("") { a, b -> if (b.length > a.length) b else a }

fun dependencyKeys(dependency: String): List<String> {
    val name = normalise(dependency)
    if (!name.startsWith("@")) return listOf(name)
    val scope = name.drop(1).split('/')[0]
    return if (scope.isNotEmpty()) listOf(name, scope) else listOf(name)
}

/** The user's (normalised) tags that match the repo's topics, language or dependencies. */
fun matchTags(repo: Repository, tags: List<String>): List<String> {
    val keys = buildSet {
        repo.topics.forEach { add(normalise(it)) }
        repo.primaryLanguage?.let { add(normalise(it)) }
        repo.dependencies.forEach { addAll(dependencyKeys(it)) }
    }
    return tags.filter { tag -> if (!isWildcard(tag)) tag in keys else wildcardToRegex(tag).let { re -> keys.any(re::matches) } }
}
