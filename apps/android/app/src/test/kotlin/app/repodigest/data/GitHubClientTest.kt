package app.repodigest.data

import app.repodigest.domain.Repository
import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class GitHubClientTest {
    private val server = MockWebServer()
    private lateinit var client: GitHubClient

    @Before
    fun start() {
        server.start()
        client = GitHubClient("tok", "o/data", server.url("").toString().trimEnd('/'))
    }

    @After
    fun stop() = server.close()

    private fun respond(code: Int, body: String = "", vararg headers: Pair<String, String>) =
        server.enqueue(MockResponse.Builder().code(code).body(body).apply { headers.forEach { addHeader(it.first, it.second) } }.build())

    @Test
    fun `topic search sends the query and reads names and descriptions`() = runBlocking {
        respond(200, """{"total_count":1,"items":[{"name":"react","short_description":"UI","score":1.0}]}""")
        assertEquals(listOf(TopicHit("react", "UI")), client.searchTopics(" rea "))
        val request = server.takeRequest()
        assertEquals("/search/topics?q=rea&per_page=15", request.url.encodedPath + "?" + request.url.encodedQuery)
        assertEquals("Bearer tok", request.headers["authorization"])
    }

    @Test
    fun `a refused search retries without the token`() = runBlocking {
        respond(401)
        respond(200, """{"total_count":0,"items":[]}""")
        assertEquals(emptyList<TopicHit>(), client.searchTopics("x"))
        server.takeRequest()
        assertEquals(null, server.takeRequest().headers["authorization"])
    }

    private val rocket = """{"id":7,"node_id":"R_7","full_name":"acme/rocket","description":null,"language":"Kotlin","topics":["cli"],
        "archived":true,"private":false,"stargazers_count":42,"forks":1}"""

    @Test
    fun `a repo lookup reads the metadata and follows a rename`() = runBlocking {
        respond(301, "", "location" to "/repositories/7")
        respond(200, rocket)
        assertEquals(
            Repository(7, "R_7", "acme/rocket", null, "Kotlin", listOf("cli"), emptyList(), true, 42),
            client.findPublicRepo("old/rocket"),
        )
        assertEquals("/repos/old/rocket", server.takeRequest().url.encodedPath)
        assertEquals("/repositories/7", server.takeRequest().url.encodedPath)
    }

    @Test
    fun `a missing or private repo is not found, a rate limit is an error`() = runBlocking {
        respond(404)
        respond(200, rocket.replace("\"private\":false", "\"private\":true"))
        respond(403, "", "x-ratelimit-remaining" to "0")
        assertEquals(null, client.findPublicRepo("acme/nope"))
        assertEquals(null, client.findPublicRepo("acme/rocket"))
        assertEquals(403, (runCatching { client.findPublicRepo("acme/rocket") }.exceptionOrNull() as GitHubError).status)
    }

    @Test
    fun `conditional read reports unchanged, missing and found`() = runBlocking {
        respond(304)
        respond(404)
        respond(200, "{}", "etag" to "\"e1\"")
        assertEquals(Fetched.Unchanged, client.readFileIfChanged("a.json", "\"e0\""))
        assertEquals(Fetched.Missing, client.readFileIfChanged("a.json", null))
        assertEquals(Fetched.Found("{}", "\"e1\""), client.readFileIfChanged("a.json", null))
        assertEquals("\"e0\"", server.takeRequest().headers["if-none-match"])
    }

    @Test
    fun `starting a workflow sends its inputs and returns the run id`() = runBlocking {
        respond(200, """{"workflow_run_id":77,"run_url":"u","html_url":"h"}""")
        assertEquals(77L, client.startWorkflow("assess.yml", mapOf("repos" to "a/b c/d", "rules" to "work")))
        val request = server.takeRequest()
        assertEquals("/repos/o/data/actions/workflows/assess.yml/dispatches", request.url.encodedPath)
        assertEquals("""{"ref":"main","inputs":{"repos":"a/b c/d","rules":"work"},"return_run_details":true}""", request.body?.utf8())
    }

    @Test
    fun `a run has no conclusion until it ends`() = runBlocking {
        respond(200, """{"id":77,"status":"in_progress","conclusion":null}""")
        respond(200, """{"id":77,"status":"completed","conclusion":"failure"}""")
        assertEquals(null, client.runConclusion(77))
        assertEquals("failure", client.runConclusion(77))
    }

    @Test
    fun `a run tells its jobs and steps`() = runBlocking {
        respond(200, """{"total_count":1,"jobs":[{"id":5,"name":"assess","status":"in_progress","conclusion":null,"started_at":"2026-12-15T01:00:00Z","completed_at":null,
            "steps":[{"name":"Assess","status":"pending","conclusion":null,"number":6,"started_at":null,"completed_at":null}]}]}""")
        val job = client.runJobs(77).single()
        assertEquals("2026-12-15T01:00:00Z", job.startedAt)
        assertEquals("pending", job.steps.single().status)
    }

    @Test
    fun `a commit that loses the race reports the ref moved`() = runBlocking {
        respond(200, """{"object":{"sha":"c1"}}""")
        respond(200, """{"sha":"c1","tree":{"sha":"t1"}}""")
        respond(201, """{"sha":"t2"}""")
        respond(201, """{"sha":"c2"}""")
        respond(422, """{"message":"not a fast forward"}""")
        val error = runCatching { client.commitFiles(listOf(FileWrite("a.json", "{}\n")), "sync") }.exceptionOrNull()
        assertTrue(error.toString(), error is RefMovedError)
    }

    @Test
    fun `401 and a permission 403 are access errors, a rate limit 403 is not`() = runBlocking {
        respond(401)
        respond(403, "", "x-ratelimit-remaining" to "10")
        respond(403, "", "x-ratelimit-remaining" to "0")
        assertTrue(runCatching { client.checkAccess() }.exceptionOrNull() is AccessError)
        assertTrue(runCatching { client.checkAccess() }.exceptionOrNull() is AccessError)
        assertEquals(403, (runCatching { client.checkAccess() }.exceptionOrNull() as GitHubError).status)
    }
}
