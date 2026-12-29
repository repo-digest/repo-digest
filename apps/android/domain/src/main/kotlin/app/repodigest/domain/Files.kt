// Data repo file contract (specs/001-repo-discovery-digest/contracts/data-repo-files.md).
// Mirrors libs/domain/src/files.ts, which the pipeline writes with; field names and JSON shape must match.
package app.repodigest.domain

import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.intOrNull

/** ISO 8601 UTC with milliseconds, as JavaScript's Date#toISOString writes it. */
typealias Iso = String

/** YYYY-MM-DD in Asia/Singapore. */
typealias DigestDate = String

/** GitHub databaseId. Files key records by its decimal string. */
typealias RepoId = Long

@Serializable
enum class Source(val label: String) {
    @SerialName("github-trending") GithubTrending("GitHub Trending"),
    @SerialName("trendshift") Trendshift("Trendshift"),
    @SerialName("topic-search") TopicSearch("Topic search"),
    @SerialName("hacker-news") HackerNews("Hacker News"),
}

@Serializable
enum class Status(val label: String) {
    @SerialName("to-try") ToTry("To try"),
    @SerialName("tried") Tried("Tried"),
    @SerialName("using") Using("Using"),
    @SerialName("dropped") Dropped("Dropped"),
}

@Serializable
data class Lww<T>(val value: T, val updatedAt: Iso)

@Serializable
data class Repository(
    val id: RepoId,
    val nodeId: String,
    val nameWithOwner: String,
    val description: String?,
    val primaryLanguage: String?,
    val topics: List<String>,
    val dependencies: List<String>,
    val isArchived: Boolean,
    val stars: Long,
) {
    val url: String get() = "https://github.com/$nameWithOwner"
}

@Serializable
enum class SignalKind {
    @SerialName("stars-today") StarsToday,
    @SerialName("rank") Rank,
    @SerialName("points") Points,
    @SerialName("tag") Tag,
}

/** Display only. Never used for ranking (R10). `value` is a number or a string. */
@Serializable
data class Signal(val kind: SignalKind, val value: JsonPrimitive)

@Serializable
data class Sighting(val source: Source, val signal: Signal)

/** Star gain scaled to 7 days. A null StarGain means unknown: no snapshot 1-7 days old (R10). */
@Serializable
data class StarGain(val value: Long, val basisDays: Int)

@Serializable
data class Card(
    val repo: Repository,
    val summary: String,
    val sightings: List<Sighting>,
    val gain: StarGain?,
    val matchedTags: List<String>,
    val isWildcard: Boolean,
    val score: Double,
)

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class DigestFile(
    val version: Int = FILE_VERSION,
    val date: DigestDate,
    val generatedAt: Iso,
    val cards: List<Card>,
    /** FR-005b: later batches, revealed on request. Absent in older files. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val extraCards: List<Card>? = null,
    val failedSources: List<Source>,
)

@Serializable
data class TagBase(val value: Double, val setAt: Iso)

@Serializable
data class TagEntry(val base: TagBase, val removed: Lww<Boolean>)

@Serializable
data class ProfileFile(val version: Int = FILE_VERSION, val tags: Map<String, TagEntry> = emptyMap()) {
    /** Tags the user has now, sorted. */
    val activeTags: List<String> get() = tags.filterValues { !it.removed.value }.keys.sorted()
}

@Serializable
enum class SwipeAction {
    @SerialName("save") Save,
    @SerialName("skip") Skip,
    /** Undo tombstone. */
    @SerialName("none") None,
}

@Serializable
data class SwipeEntry(val action: SwipeAction, val at: Iso, val matchedTags: List<String>, val gainAtSkip: Long?)

@Serializable
data class SwipesFile(val version: Int = FILE_VERSION, val swipes: Map<String, SwipeEntry> = emptyMap())

@Serializable
enum class Origin {
    @SerialName("digest") Digest,
    @SerialName("brief") Brief,
    /** FR-021e: added by URL. */
    @SerialName("manual") Manual,
}

@OptIn(ExperimentalSerializationApi::class)
@Serializable
data class SavedEntry(
    val repo: Repository,
    val savedAt: Iso,
    val origin: Origin,
    val note: Lww<String>,
    val status: Lww<Status>,
    val removed: Lww<Boolean>,
    /** FR-021a. Absent in older files, which means not reviewed. */
    @EncodeDefault(EncodeDefault.Mode.NEVER) val reviewed: Lww<Boolean>? = null,
) {
    val isReviewed: Boolean get() = reviewed?.value ?: false
}

@Serializable
data class SavedFile(val version: Int = FILE_VERSION, val saved: Map<String, SavedEntry> = emptyMap())

@Serializable
data class StarPoint(val date: DigestDate, val stars: Long)

@Serializable
data class StarHistory(val nodeId: String, val history: List<StarPoint>)

@Serializable
data class StarsFile(val version: Int = FILE_VERSION, val repos: Map<String, StarHistory> = emptyMap())

@Serializable
data class RepoStatus(val isArchived: Boolean, val unavailable: Boolean)

@Serializable
data class RepoStatusFile(val version: Int = FILE_VERSION, val repos: Map<String, RepoStatus> = emptyMap())

/** What the user picks before an assessment: judge by their work rules, or without them. */
@Serializable
enum class Rules(val label: String) {
    @SerialName("work") Work("Work"),
    @SerialName("personal") Personal("Personal");

    /** As the workflow's `rules` input and runs.json write it. */
    val key: String get() = name.lowercase()
}

/** `commit` is the one that was read. */
@Serializable
data class AssessedRepo(val name: String, val commit: String, val verdict: Verdict, val reason: String)

@Serializable
data class AssessmentRun(
    /** The GitHub Actions run id. The full report is assessments/<id>.md. */
    val id: String,
    val finishedAt: Iso,
    val rules: Rules,
    /** The prompt that starts a verification of the Trial and Watch repos. Empty when there are none. */
    val handoff: String,
    val verdicts: List<AssessedRepo>,
)

/** FR-021f: what assess.yml found, oldest run first. */
@Serializable
data class AssessmentsFile(val version: Int = FILE_VERSION, val runs: List<AssessmentRun> = emptyList())

/** How the source repo backs a lesson, strongest first. It does not say that the lesson helps the user. */
@Serializable
enum class Evidence {
    @SerialName("measured") Measured,
    @SerialName("observed") Observed,
    @SerialName("claimed") Claimed;

    /** As the files write it. */
    val key: String get() = name.lowercase()
}

@Serializable
enum class Effort {
    @SerialName("low") Low,
    @SerialName("medium") Medium,
    @SerialName("high") High;

    val key: String get() = name.lowercase()
}

@Serializable
data class LessonSource(
    /** The assessment, with its report at assessments/<runId>.md. */
    val runId: String,
    val repo: String,
    /** The one that was read. */
    val commit: String,
    val evidence: Evidence,
    /** The file, result or issue that shows it. */
    val detail: String,
)

@Serializable
data class Lesson(
    /** "L" and a number. Never used again, because results and pasted tables name it. */
    val id: String,
    /** One sentence that makes sense without the source repo. */
    val text: String,
    /** Where the user could apply it. */
    val use: String,
    val effort: Effort,
    /** Oldest first. A later assessment that finds the same lesson adds one. */
    val sources: List<LessonSource>,
)

/** FR-021l: the lessons of all assessments, oldest first. Only assess.yml writes them. */
@Serializable
data class LessonsFile(val version: Int = FILE_VERSION, val nextId: Int = 1, val lessons: List<Lesson> = emptyList())

@Serializable
enum class LessonResult(val label: String) {
    @SerialName("proven") Proven("Proven"),
    @SerialName("not-proven") NotProven("Not proven"),
    @SerialName("already") Already("Already do this"),
    @SerialName("rejected") Rejected("Rejected"),
}

/** The reason is one line. Empty when the user set the result by hand. */
@Serializable
data class LessonOutcome(val result: LessonResult, val reason: String)

/**
 * FR-021n: what verifying each lesson showed, by lesson id and then by project. The project "*" is a result that holds
 * in every project. Null means cleared.
 */
@Serializable
data class LessonOutcomesFile(
    val version: Int = FILE_VERSION,
    val outcomes: Map<String, Map<String, Lww<LessonOutcome?>>> = emptyMap(),
    /** The projects that the user added, by name. False means removed. One with a result is in the list without this. */
    val projects: Map<String, Lww<Boolean>> = emptyMap(),
)

const val FILE_VERSION = 1

object Paths {
    const val PROFILE = "profile.json"
    const val SWIPES = "state/swipes.json"
    const val SAVED = "state/saved.json"
    const val LESSON_OUTCOMES = "state/lesson-results.json"
    const val STARS = "snapshots/stars.json"
    const val REPO_STATUS = "meta/repo-status.json"
    const val ASSESSMENTS = "assessments/runs.json"
    const val LESSONS = "assessments/lessons.json"
    fun report(runId: String) = "assessments/$runId.md"
    fun digest(date: DigestDate) = "digests/$date.json"
}

class UnsupportedVersionError(path: String, version: Any?) :
    Exception("$path has version $version; this app reads version $FILE_VERSION. Update the app.")

val DataJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
    explicitNulls = true
}

/** Parse a data repo file. Missing means empty; a newer version throws so nothing is overwritten. */
fun <T> parseFile(path: String, text: String?, serializer: KSerializer<T>, empty: () -> T): T {
    if (text == null) return empty()
    val version = DataJson.parseToJsonElement(text).jsonObject["version"]?.jsonPrimitive?.intOrNull
    if (version != FILE_VERSION) throw UnsupportedVersionError(path, version)
    return DataJson.decodeFromString(serializer, text)
}

/** Pretty JSON with sorted keys, byte-identical to the TypeScript stableStringify, so unchanged files never get rewritten. */
fun <T> stableStringify(serializer: KSerializer<T>, value: T): String =
    JsJson.stringify(DataJson.encodeToJsonElement(serializer, value)) + "\n"
