package app.repodigest.domain

import kotlinx.serialization.json.JsonPrimitive

fun repo(id: Long, name: String = "acme/repo$id", stars: Long = 100, topics: List<String> = emptyList()) =
    Repository(id, "N$id", name, "Does $id things", "Kotlin", topics, emptyList(), false, stars)

fun card(id: Long, tags: List<String> = listOf("kotlin"), gain: StarGain? = StarGain(50, 7), wildcard: Boolean = false) = Card(
    repo(id), "Summary $id", listOf(Sighting(Source.GithubTrending, Signal(SignalKind.Rank, JsonPrimitive(id)))),
    gain, tags, wildcard, 1.0,
)

fun savedEntry(id: Long, at: Iso = "2026-12-15T00:00:00.000Z", note: String = "", status: Status = Status.ToTry) =
    SavedEntry(repo(id), at, Origin.Digest, Lww(note, at), Lww(status, at), Lww(false, at))

fun saved(vararg entries: SavedEntry) = SavedFile(saved = entries.associateBy { it.repo.id.toString() })

const val T0 = "2026-12-15T00:00:00.000Z"
const val T1 = "2026-12-15T01:00:00.000Z"
const val T2 = "2026-12-15T02:00:00.000Z"
