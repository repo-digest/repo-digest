// The app's only network dependency: reads data repo files and writes one commit per sync (R13).
package app.repodigest.data

import app.repodigest.domain.Repository
import app.repodigest.domain.RunJob
import app.repodigest.domain.isWildcard
import app.repodigest.domain.normalise
import app.repodigest.domain.wildcardSearchTerm
import app.repodigest.domain.wildcardToRegex
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import java.util.concurrent.TimeUnit

/** The token was rejected, expired, or lacks permission (FR-030a). */
class AccessError(message: String = "Access expired or revoked") : Exception(message)

/** The data repo's main branch moved while a sync was committing; re-read, re-merge and retry. */
class RefMovedError : Exception("The data repo changed during sync")

class GitHubError(val status: Int, message: String) : Exception(message)

data class FileWrite(val path: String, val content: String)

data class TopicHit(val name: String, val description: String?)

sealed interface Fetched {
    data object Unchanged : Fetched
    data object Missing : Fetched
    data class Found(val text: String, val etag: String?) : Fetched
}

class GitHubClient(
    private val token: String,
    private val repo: String,
    private val api: String = DEFAULT_API,
    private val http: OkHttpClient = sharedHttp,
) {
    /** Throws AccessError for a bad token, GitHubError(404) when the token can't see the repo. */
    suspend fun checkAccess() = exchange(get("/repos/$repo")) { assertOk(it); Unit }

    /** GitHub topics matching a query, most relevant first. GitHub has no "list all topics" endpoint. */
    suspend fun searchTopics(query: String): List<TopicHit> {
        val body = publicJson("/search/topics", mapOf("q" to query.trim(), "per_page" to "15"))
        return json.decodeFromString(TopicSearch.serializer(), body).items.map { TopicHit(it.name, it.short_description) }
    }

    /** True when at least one public repo carries this exact topic (so the tag can ever match). */
    suspend fun topicExists(topic: String): Boolean {
        if (isWildcard(topic)) {
            val re = wildcardToRegex(topic)
            return searchTopics(wildcardSearchTerm(topic)).any { re.matches(normalise(it.name)) }
        }
        val body = publicJson("/search/repositories", mapOf("q" to "topic:$topic", "per_page" to "1"))
        return json.decodeFromString(TotalCount.serializer(), body).total_count > 0
    }

    /** Raw file text, or null when the file doesn't exist yet. */
    suspend fun readFile(path: String): String? = exchange(raw(path)) {
        if (it.code == 404) null else assertOk(it).body.string()
    }

    /** Raw file bytes (for binary files), or null when the file doesn't exist. */
    suspend fun readFileBytes(path: String): ByteArray? = exchange(raw(path)) {
        if (it.code == 404) null else assertOk(it).body.bytes()
    }

    /** Like readFile, but conditional: a 304 doesn't count against the rate limit, so it's cheap on every sync. */
    suspend fun readFileIfChanged(path: String, etag: String?): Fetched {
        val request = raw(path).newBuilder().apply { if (etag != null) header("if-none-match", etag) }.build()
        return exchange(request) {
            when (it.code) {
                304 -> Fetched.Unchanged
                404 -> Fetched.Missing
                else -> Fetched.Found(assertOk(it).body.string(), it.header("etag"))
            }
        }
    }

    /** One commit containing every file (Git Data API). Throws RefMovedError if main moved meanwhile. */
    suspend fun commitFiles(files: List<FileWrite>, message: String) {
        if (files.isEmpty()) return
        val ref = try {
            json.decodeFromString(Ref.serializer(), jsonCall(get("/repos/$repo/git/ref/heads/$BRANCH")))
        } catch (e: GitHubError) {
            if (e.status == 404 || e.status == 409) throw GitHubError(e.status, "The data repo has no main branch yet. Add a README to it first.")
            throw e
        }
        val parent = json.decodeFromString(Commit.serializer(), jsonCall(get("/repos/$repo/git/commits/${ref.`object`.sha}")))
        val tree = json.decodeFromString(Sha.serializer(), jsonCall(post("/repos/$repo/git/trees", json.encodeToString(
            NewTree.serializer(), NewTree(parent.tree.sha, files.map { TreeEntry(it.path, "100644", "blob", it.content) }),
        ))))
        val commit = json.decodeFromString(Sha.serializer(), jsonCall(post("/repos/$repo/git/commits", json.encodeToString(
            NewCommit.serializer(), NewCommit(message, tree.sha, listOf(ref.`object`.sha)),
        ))))
        val patch = builder("/repos/$repo/git/refs/heads/$BRANCH")
            .patch("""{"sha":"${commit.sha}","force":false}""".toRequestBody(JSON)).build()
        exchange(patch) {
            if (it.code == 422) throw RefMovedError()
            assertOk(it)
        }
    }

    suspend fun dispatchWorkflow(workflow: String) {
        exchange(post("/repos/$repo/actions/workflows/$workflow/dispatches", """{"ref":"$BRANCH","inputs":{}}""")) { assertOk(it) }
    }

    /** Start a workflow that takes inputs. Returns the id of its run. */
    suspend fun startWorkflow(workflow: String, inputs: Map<String, String>): Long {
        val body = json.encodeToString(Dispatch.serializer(), Dispatch(BRANCH, inputs, return_run_details = true))
        return json.decodeFromString(Dispatched.serializer(), jsonCall(post("/repos/$repo/actions/workflows/$workflow/dispatches", body))).workflow_run_id
    }

    /** How a workflow run ended, e.g. "success" or "failure". Null while it is queued or running. */
    suspend fun runConclusion(runId: Long): String? =
        json.decodeFromString(RunState.serializer(), jsonCall(get("/repos/$repo/actions/runs/$runId"))).conclusion

    /** The jobs of a workflow run with their steps, to tell how far it is. */
    suspend fun runJobs(runId: Long): List<RunJob> =
        json.decodeFromString(RunJobs.serializer(), jsonCall(get("/repos/$repo/actions/runs/$runId/jobs"))).jobs

    /** True when the workflow has a queued or in-progress run (R2). */
    suspend fun hasActiveRun(workflow: String): Boolean = listOf("queued", "in_progress").any { status ->
        val body = jsonCall(get("/repos/$repo/actions/workflows/$workflow/runs?status=$status&per_page=1"))
        json.decodeFromString(TotalCount.serializer(), body).total_count > 0
    }

    /**
     * A public repo by owner/name, following renames. Null when there is none, or when it is private: the pipeline
     * can't refresh a private repo's stars. Its dependencies stay empty, since only the pipeline reads manifests.
     */
    suspend fun findPublicRepo(nameWithOwner: String): Repository? {
        val body = try {
            publicJson("/repos/$nameWithOwner", emptyMap())
        } catch (e: GitHubError) {
            if (e.status == 404 || e.status == 451) return null // 451: taken down for legal reasons
            throw e
        }
        val r = json.decodeFromString(RepoDetails.serializer(), body)
        if (r.private) return null
        return Repository(r.id, r.node_id, r.full_name, r.description, r.language, r.topics, emptyList(), r.archived, r.stargazers_count)
    }

    /** For public data only: if this token is refused (a repo-scoped token can be), retry anonymously. */
    private suspend fun publicJson(path: String, query: Map<String, String>): String {
        val url = "$api$path".toHttpUrl().newBuilder().apply { query.forEach { (k, v) -> addQueryParameter(k, v) } }.build()
        val authed = headers(Request.Builder().url(url)).build()
        return try {
            exchange(authed) { assertOk(it).body.string() }
        } catch (_: AccessError) {
            exchange(authed.newBuilder().removeHeader("authorization").build()) { assertOk(it).body.string() }
        }
    }

    private suspend fun jsonCall(request: Request): String = exchange(request) { assertOk(it).body.string() }

    private fun builder(path: String) = headers(Request.Builder().url("$api$path"))

    private fun headers(b: Request.Builder) = b
        .header("accept", "application/vnd.github+json")
        .header("authorization", "Bearer $token")
        .header("x-github-api-version", "2022-11-28")
        .header("cache-control", "no-store")

    private fun get(path: String) = builder(path).build()
    private fun post(path: String, body: String) = builder(path).post(body.toRequestBody(JSON)).build()
    private fun raw(path: String) = builder("/repos/$repo/contents/$path?ref=$BRANCH").header("accept", "application/vnd.github.raw+json").build()

    /** One HTTP exchange, body included, off the main thread; cancelling the coroutine cancels the call. */
    private suspend fun <T> exchange(request: Request, read: (Response) -> T): T = withContext(Dispatchers.IO) {
        val call = http.newCall(request)
        val job = coroutineContext[Job]
        val cancel = job?.invokeOnCompletion { if (job.isCancelled) call.cancel() }
        try {
            call.execute().use(read)
        } finally {
            cancel?.dispose()
        }
    }

    private fun assertOk(res: Response): Response {
        if (res.isSuccessful) return res
        if (res.code == 401) throw AccessError()
        if (res.code == 403 && res.header("x-ratelimit-remaining") != "0") throw AccessError("Token lacks permission")
        val detail = runCatching { res.peekBody(160).string() }.getOrDefault("")
        throw GitHubError(res.code, "GitHub HTTP ${res.code}: $detail")
    }

    @Suppress("PropertyName")
    @Serializable private data class TopicSearch(val items: List<TopicItem>)
    @Suppress("PropertyName")
    @Serializable private data class TopicItem(val name: String, val short_description: String? = null)
    @Suppress("PropertyName")
    @Serializable private data class TotalCount(val total_count: Int)
    @Suppress("PropertyName")
    @Serializable private data class RepoDetails(
        val id: Long, val node_id: String, val full_name: String, val description: String? = null, val language: String? = null,
        val topics: List<String> = emptyList(), val archived: Boolean = false, val private: Boolean = false, val stargazers_count: Long,
    )
    @Suppress("PropertyName")
    @Serializable private data class Dispatch(val ref: String, val inputs: Map<String, String>, val return_run_details: Boolean)
    @Suppress("PropertyName")
    @Serializable private data class Dispatched(val workflow_run_id: Long)
    @Serializable private data class RunState(val conclusion: String? = null)
    @Serializable private data class RunJobs(val jobs: List<RunJob>)
    @Serializable private data class Sha(val sha: String)
    @Serializable private data class Ref(val `object`: Sha)
    @Serializable private data class Commit(val tree: Sha)
    @Serializable private data class TreeEntry(val path: String, val mode: String, val type: String, val content: String)
    @Suppress("PropertyName")
    @Serializable private data class NewTree(val base_tree: String, val tree: List<TreeEntry>)
    @Serializable private data class NewCommit(val message: String, val tree: String, val parents: List<String>)

    companion object {
        const val DEFAULT_API = "https://api.github.com"
        private const val BRANCH = "main"
        private val JSON = "application/json".toMediaType()
        private val json = Json { ignoreUnknownKeys = true }
        val sharedHttp: OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .cache(null)
            .build()
    }
}
