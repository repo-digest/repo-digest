// FR-021c: the saved repos the user picked, as JSON to paste into a chat for evaluation.
package app.repodigest.domain

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable

/** The standard evaluation brief that leads every export, one line per entry so it reads well as JSON. */
val EVALUATION_INSTRUCTIONS: List<String> = listOf(
    "You are evaluating GitHub repositories I saved from my daily discovery digest. For each repo in `repos`, decide whether it is worth adopting for my work.",
    "Research each repo yourself: open its README, docs, source, issues, pull requests, releases and license. Do not rely on its description or star count alone. If you cannot access something, say so instead of guessing.",
    "Assess each repo on:",
    "1. Claims: what it says it does, and whether the code, docs, demos and benchmarks back that up. Flag marketing language, unverified benchmarks, and features that are planned rather than shipped.",
    "2. Usefulness: the concrete problem it solves, for whom, and how it compares to established alternatives (name them).",
    "3. Functionality and maturity: what actually works today, test coverage, release history, breaking-change risk, and how hard it is to adopt.",
    "4. Health and trust: maintenance activity, bus factor, responsiveness to issues, license, dependencies and security posture. Read `stars` and `starsPerDay` as attention, not quality, and say when growth looks like hype.",
    "5. Fit: how it fits my interests (`context.interests`) and my own notes (`note`). If you need to know what I am building to judge fit, ask me before the final verdict rather than assuming.",
    "For each repo, give a verdict of Adopt (use it now), Trial (try it on something small), Watch (promising, not ready) or Skip, with a one-line reason, your confidence (high/medium/low), and the specific evidence it rests on.",
    "End with a Markdown table with the columns name, verdict and reason: each repo's exact `name`, its verdict word, and a one-line reason. Order it best first, and point out any repos that overlap so I only pick one.",
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class EvaluationRepo(
    val name: String,
    val url: String,
    val description: String?,
    val language: String?,
    val topics: List<String>,
    val stars: Long,
    val starsPerDay: Long?,
    val archived: Boolean,
    val savedAt: Iso,
    val status: Status,
    /** Only present when the user wrote one. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val note: String? = null,
)

@Serializable
data class EvaluationContext(val exportedAt: Iso, val interests: List<String>)

@Serializable
data class EvaluationExport(val instructions: List<String>, val context: EvaluationContext, val repos: List<EvaluationRepo>)

data class SavedRow(val entry: SavedEntry, val trend: StarTrend)

/** Repos keep the order given, so the export matches what the user sees. */
fun evaluationExport(items: List<SavedRow>, interests: List<String>, exportedAt: Iso) = EvaluationExport(
    instructions = EVALUATION_INSTRUCTIONS,
    context = EvaluationContext(exportedAt, interests.sorted()),
    repos = items.map { (entry, trend) ->
        val repo = entry.repo
        EvaluationRepo(
            name = repo.nameWithOwner,
            url = repo.url,
            description = repo.description,
            language = repo.primaryLanguage,
            topics = repo.topics,
            stars = trend.stars,
            starsPerDay = trend.perDay,
            archived = repo.isArchived,
            savedAt = entry.savedAt,
            status = entry.status.value,
            note = entry.note.value.jsTrim().ifEmpty { null },
        )
    },
)

@OptIn(ExperimentalSerializationApi::class)
private val ExportJson = kotlinx.serialization.json.Json {
    prettyPrint = true
    prettyPrintIndent = "  "
    encodeDefaults = true
    explicitNulls = true
}

/** The export as JSON.stringify(value, null, 2) writes it (keys in declared order, not sorted). */
fun evaluationExportJson(export: EvaluationExport): String = ExportJson.encodeToString(EvaluationExport.serializer(), export)
