package app.repodigest.data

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
