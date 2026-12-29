package app.repodigest.domain

import kotlinx.serialization.KSerializer
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray
import kotlinx.serialization.json.add
import kotlinx.serialization.builtins.ListSerializer
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.DynamicTest
import org.junit.jupiter.api.TestFactory
import java.io.File

/** Runs libs/domain/fixtures, recorded from the TypeScript rules, so both implementations agree. */
class SharedFixturesTest {
    private val dir = File(System.getProperty("fixtures"))

    private fun cases(name: String): List<Pair<JsonElement, JsonElement>> =
        Json.parseToJsonElement(File(dir, "$name.json").readText()).jsonObject.getValue("cases").jsonArray.map {
            it.jsonObject.getValue("input") to it.jsonObject.getValue("expected")
        }

    private fun JsonElement.str(key: String) = jsonObject.getValue(key).jsonPrimitive.content
    private fun JsonElement.strings(key: String) = jsonObject.getValue(key).jsonArray.map { it.jsonPrimitive.content }
    private fun history(e: JsonElement): List<StarPoint>? =
        (e as? JsonArray)?.let { DataJson.decodeFromJsonElement(ListSerializer(StarPoint.serializer()), it) }

    private fun <T> decode(serializer: KSerializer<T>, input: JsonElement, key: String): T =
        DataJson.decodeFromJsonElement(serializer, input.jsonObject.getValue(key))

    private fun savedOf(names: List<String>): SavedFile {
        val at = "2026-12-15T00:00:00.000Z"
        return SavedFile(saved = names.mapIndexed { i, name ->
            val id = i + 1L
            id.toString() to SavedEntry(
                Repository(id, "N$id", name, null, null, emptyList(), emptyList(), false, 10),
                at, Origin.Digest, Lww("", at), Lww(Status.ToTry, at), Lww(false, at),
            )
        }.toMap())
    }

    private val rules: Map<String, (JsonElement) -> JsonElement> = mapOf(
        "stable-stringify" to { input -> JsonPrimitive(JsJson.stringify(input) + "\n") },
        "verdicts" to { input ->
            val plan = planVerdicts(parseVerdicts(input.str("text")), savedOf(input.strings("saved")))
            buildJsonObject {
                putJsonArray("matched") {
                    plan.matched.forEach { m ->
                        add(buildJsonObject { put("name", m.name); put("verdict", m.verdict.name); put("reason", m.reason); put("repoId", m.repoId) })
                    }
                }
                putJsonArray("unknown") { plan.unknown.forEach { add(it) } }
                put("edits", JsonObject(plan.edits.mapValues { (_, e) ->
                    buildJsonObject {
                        e.note?.let { put("note", it) }
                        e.reviewed?.let { put("reviewed", it) }
                        e.status?.let { put("status", DataJson.encodeToJsonElement(Status.serializer(), it)) }
                    }
                }))
            }
        },
        "verdict-note" to { input ->
            JsonPrimitive(withVerdictNote(input.str("note"), Verdict.valueOf(input.str("verdict")), input.str("reason")))
        },
        "star-gain" to { input ->
            val gain = starGain(history(input.jsonObject.getValue("history")).orEmpty(), input.str("today"), input.jsonObject.getValue("starsToday").jsonPrimitive.long)
            gain?.let { DataJson.encodeToJsonElement(StarGain.serializer(), it) } ?: JsonNull
        },
        "star-trend" to { input ->
            val t = starTrend(history(input.jsonObject.getValue("history")), input.jsonObject.getValue("starsAtSave").jsonPrimitive.long)
            buildJsonObject { put("stars", t.stars); put("perDay", t.perDay) }
        },
        "match-tags" to { input ->
            val r = input.jsonObject.getValue("repo")
            val repo = Repository(
                1, "N1", "a/b", null, (r.jsonObject["primaryLanguage"] as? JsonPrimitive)?.takeIf { it.isString }?.content,
                r.strings("topics"), r.strings("dependencies"), false, 0,
            )
            JsonArray(matchTags(repo, input.strings("tags")).map(::JsonPrimitive))
        },
        "repo-url" to { input -> parseRepoUrl(input.str("text"))?.let(::JsonPrimitive) ?: JsonNull },
        "saved-add" to { input ->
            val state = input.jsonObject.getValue("state").jsonObject
            val added = addSaved(
                SavedState(
                    DataJson.decodeFromJsonElement(SavedFile.serializer(), state.getValue("saved")),
                    DataJson.decodeFromJsonElement(SwipesFile.serializer(), state.getValue("swipes")),
                ),
                DataJson.decodeFromJsonElement(Repository.serializer(), input.jsonObject.getValue("repo")),
                input.str("now"),
            )
            added?.let {
                buildJsonObject {
                    put("saved", DataJson.encodeToJsonElement(SavedFile.serializer(), it.saved))
                    put("swipes", DataJson.encodeToJsonElement(SwipesFile.serializer(), it.swipes))
                }
            } ?: JsonNull
        },
        "waiting-run" to { input ->
            val notes = input.jsonObject.getValue("notes").jsonObject
            val saved = savedOf(input.strings("saved")).let { file ->
                file.copy(saved = file.saved.mapValues { (id, e) -> notes[id]?.let { e.copy(note = e.note.copy(value = it.jsonPrimitive.content)) } ?: e })
            }
            val runs = DataJson.decodeFromJsonElement(ListSerializer(AssessmentRun.serializer()), input.jsonObject.getValue("runs"))
            val handledAt = (input.jsonObject.getValue("handledAt") as? JsonPrimitive)?.takeIf { it.isString }?.content
            waitingRun(AssessmentsFile(runs = runs), handledAt, input.strings("handled"), saved)?.let { DataJson.encodeToJsonElement(AssessmentRun.serializer(), it) } ?: JsonNull
        },
        "assessment-progress" to { input ->
            val stage = input.jsonObject.getValue("jobs").takeIf { it !is JsonNull }
                ?.let { assessmentStage(DataJson.decodeFromJsonElement(ListSerializer(RunJob.serializer()), it)) }
            val progress = assessmentProgress(stage, input.jsonObject.getValue("repos").jsonPrimitive.int, java.time.Instant.parse(input.str("now")))
            buildJsonObject {
                put("stage", stage?.let { DataJson.encodeToJsonElement(AssessmentStage.serializer(), it) } ?: JsonNull)
                put("percent", JsonPrimitive(progress.percent))
                put("text", JsonPrimitive(progress.text))
            }
        },
        "saved-view" to { input ->
            val name = input.str("name")
            val entry = savedOf(listOf(name)).saved.getValue("1").let { e ->
                val description = (input.jsonObject.getValue("description") as? JsonPrimitive)?.takeIf { it.isString }?.content
                e.copy(repo = e.repo.copy(description = description), note = e.note.copy(value = input.str("note")))
            }
            val runs = DataJson.decodeFromJsonElement(ListSerializer(AssessmentRun.serializer()), input.jsonObject.getValue("runs"))
            buildJsonObject {
                put("matches", matchesSearch(entry, input.str("search")))
                put("verdict", verdictOf(input.str("note"))?.name)
                put("report", lastRunOf(AssessmentsFile(runs = runs), name)?.let { repoReportPath(it.id, name) })
            }
        },
        "lessons" to { input ->
            val outcomes = decode(LessonOutcomesFile.serializer(), input, "outcomes")
            val project = input.jsonObject.getValue("project").jsonPrimitive.contentOrNull
            val rows = lessonRows(decode(LessonsFile.serializer(), input, "file"), outcomes, project)
            val projects = lessonProjects(outcomes)
            buildJsonObject {
                putJsonArray("projects") { projects.forEach { add(it) } }
                putJsonArray("labels") { (projects + "*" + "other/new").forEach { add(projectLabel(it, projects)) } }
                putJsonArray("rows") {
                    rows.forEach { r ->
                        add(buildJsonObject {
                            put("id", r.lesson.id)
                            putJsonArray("results") { r.results.forEach { add(projectResult(it)) } }
                            put("shown", r.shown?.let(::projectResult) ?: JsonNull)
                            put("tried", r.tried)
                            put("mixed", r.mixed)
                            put("evidence", r.evidence.key)
                            putJsonArray("repos") { r.repos.forEach { add(it) } }
                            put("matches", matchesLesson(r, input.str("search")))
                        })
                    }
                }
                put("prompt", lessonPrompt(rows, project))
            }
        },
        "lesson-results" to { input ->
            val known = input.strings("known")
            val results = parseLessonResults(input.str("text"))
            val typed = input.jsonObject.getValue("typed").jsonPrimitive.contentOrNull
            val project = if (typed == null) lessonResultProject(results, known) else toProject(typed, known)
            val plan = planLessonResults(results, decode(LessonsFile.serializer(), input, "file"), known, project)
            buildJsonObject {
                put("project", project)
                put("asks", plan.asks)
                putJsonArray("matched") {
                    plan.matched.forEach { m ->
                        val outcome = DataJson.encodeToJsonElement(LessonOutcome.serializer(), m.outcome).jsonObject
                        add(JsonObject(outcome + mapOf("id" to JsonPrimitive(m.id), "project" to JsonPrimitive(m.project), "text" to JsonPrimitive(m.text))))
                    }
                }
                putJsonArray("unknown") { plan.unknown.forEach { add(it) } }
            }
        },
        "lesson-outcomes" to { input ->
            val file = decode(LessonOutcomesFile.serializer(), input, "file")
            val edits = input.jsonObject.getValue("edits").jsonArray.map { e ->
                val outcome = e.jsonObject.getValue("outcome")
                LessonEdit(e.str("id"), e.str("project"), if (outcome is JsonNull) null else DataJson.decodeFromJsonElement(LessonOutcome.serializer(), outcome))
            }
            val list = input.jsonObject.getValue("list")
            val edited = if (list is JsonNull) setLessonOutcomes(file, edits, input.str("now"))
            else listLessonProject(file, list.str("project"), list.jsonObject.getValue("listed").jsonPrimitive.boolean, input.str("now"))
            val merged = mergeLessonOutcomes(edited ?: file, decode(LessonOutcomesFile.serializer(), input, "other"))
            buildJsonObject {
                put("edited", edited?.let { DataJson.encodeToJsonElement(LessonOutcomesFile.serializer(), it) } ?: JsonNull)
                put("text", stableStringify(LessonOutcomesFile.serializer(), merged))
                putJsonArray("projects") { lessonProjects(merged).forEach { add(it) } }
                put("merged", DataJson.encodeToJsonElement(LessonOutcomesFile.serializer(), merged))
            }
        },
        "pick-line" to { input ->
            val texts = input.strings("texts")
            val lines = texts.map { Line(it, Mood.Smile) }
            JsonPrimitive(lines.indexOf(pickLine(lines, input.str("day"), input.jsonObject.getValue("id").jsonPrimitive.int)))
        },
    )

    private fun projectResult(r: ProjectResult) = buildJsonObject {
        put("project", r.project)
        put("outcome", DataJson.encodeToJsonElement(LessonOutcome.serializer(), r.outcome))
    }

    @TestFactory
    fun fixtures(): List<DynamicTest> = rules.flatMap { (name, rule) ->
        cases(name).mapIndexed { i, (input, expected) ->
            DynamicTest.dynamicTest("$name case $i") { assertEquals(normalised(expected), normalised(rule(input))) }
        }
    }

    /** Compare JSON values, not their spelling: 1 and 1.0 are the same number. */
    private fun normalised(e: JsonElement): JsonElement = when (e) {
        is JsonObject -> JsonObject(e.mapValues { normalised(it.value) }.toSortedMap())
        is JsonArray -> JsonArray(e.map(::normalised))
        is JsonPrimitive -> if (!e.isString && e !is JsonNull) e.content.toDoubleOrNull()?.let(::JsonPrimitive) ?: e else e
    }
}
