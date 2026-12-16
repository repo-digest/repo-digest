// Getting the Live2D receptionist's model onto this device. The model is licensed and can't ship in the
// public repo or the APK, so it lives in the private data repo under live2d/mao/ and is fetched once with
// the user's token into app storage. Files land in a staging folder and move into place only once every
// file has arrived, so a half download is never used.
package app.repodigest.receptionist

import android.content.Context
import app.repodigest.BuildConfig
import app.repodigest.data.GitHubClient
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.io.File
import java.io.IOException

sealed interface AvatarStatus {
    data object Checking : AvatarStatus
    data class Downloading(val done: Int, val total: Int) : AvatarStatus
    data class Ready(val modelJson: File) : AvatarStatus
    data class Failed(val reason: String) : AvatarStatus
}

class AvatarAssets(context: Context, private val scope: CoroutineScope) {
    private val root = File(context.filesDir, "live2d")
    private val model = File(root, "mao")
    private val staging = File(root, "mao-download")
    private val modelJson = File(model, MODEL_FILE)
    private val _status = MutableStateFlow<AvatarStatus>(AvatarStatus.Checking)
    val status: StateFlow<AvatarStatus> = _status.asStateFlow()
    private var job: Job? = null

    /** Ready her, downloading the model with this token when it isn't on the device yet. */
    fun ensure(client: GitHubClient?) {
        if (!BuildConfig.LIVE2D) {
            _status.value = AvatarStatus.Failed("This build doesn't include the Live2D runtime.")
            return
        }
        if (modelJson.exists()) {
            _status.value = AvatarStatus.Ready(modelJson)
            return
        }
        if (job?.isActive == true) return
        if (client == null) {
            _status.value = AvatarStatus.Failed("She needs the guild seal (your token) to come in.")
            return
        }
        job = scope.launch(Dispatchers.IO) { _status.value = download(client) }
    }

    /** Start over from scratch, e.g. after a failed download. */
    fun retry(client: GitHubClient?) {
        job?.cancel()
        staging.deleteRecursively()
        model.deleteRecursively()
        _status.value = AvatarStatus.Checking
        ensure(client)
    }

    /** She couldn't be drawn (e.g. the GPU refused): show the stand-in and say why. */
    fun fail(reason: String) {
        _status.value = AvatarStatus.Failed(reason)
    }

    private suspend fun download(client: GitHubClient): AvatarStatus = try {
        staging.deleteRecursively()
        staging.mkdirs()
        val manifest = client.readFileBytes("$REMOTE/$MODEL_FILE")
            ?: return AvatarStatus.Failed("Her files aren't in the data repo (live2d/mao/).")
        val files = modelFiles(json.decodeFromString(Model3.serializer(), manifest.decodeToString()))
        var done = 0
        _status.value = AvatarStatus.Downloading(done, files.size + 1)
        File(staging, MODEL_FILE).writeBytes(manifest)
        val permits = Semaphore(PARALLEL)
        kotlinx.coroutines.coroutineScope {
            files.map { path ->
                async {
                    permits.withPermit {
                        val bytes = client.readFileBytes("$REMOTE/$path") ?: throw IOException("missing $path")
                        File(staging, path).apply { parentFile?.mkdirs() }.writeBytes(bytes)
                        synchronized(this@AvatarAssets) { done++ }
                        _status.value = AvatarStatus.Downloading(done, files.size + 1)
                    }
                }
            }.awaitAll()
        }
        model.deleteRecursively()
        if (!staging.renameTo(model)) throw IOException("couldn't move her files into place")
        AvatarStatus.Ready(modelJson)
    } catch (e: Exception) {
        if (e is kotlinx.coroutines.CancellationException) throw e
        staging.deleteRecursively()
        AvatarStatus.Failed("Her files couldn't be fetched: ${e.message ?: e.javaClass.simpleName}.")
    }

    @Serializable
    private data class Model3(@kotlinx.serialization.SerialName("FileReferences") val refs: Refs)

    @Serializable
    private data class Refs(
        @kotlinx.serialization.SerialName("Moc") val moc: String,
        @kotlinx.serialization.SerialName("Textures") val textures: List<String>,
        @kotlinx.serialization.SerialName("Physics") val physics: String? = null,
        @kotlinx.serialization.SerialName("Pose") val pose: String? = null,
        @kotlinx.serialization.SerialName("DisplayInfo") val displayInfo: String? = null,
        @kotlinx.serialization.SerialName("Expressions") val expressions: List<FileRef> = emptyList(),
        @kotlinx.serialization.SerialName("Motions") val motions: Map<String, List<FileRef>> = emptyMap(),
    )

    @Serializable
    private data class FileRef(@kotlinx.serialization.SerialName("File") val file: String)

    /** Every file the model needs, from its model3.json (paths relative to the model's folder). */
    private fun modelFiles(model: Model3): List<String> = with(model.refs) {
        listOfNotNull(moc, physics, pose, displayInfo) + textures + expressions.map { it.file } + motions.values.flatten().map { it.file }
    }.distinct()

    companion object {
        const val REMOTE = "live2d/mao"
        const val MODEL_FILE = "mao_pro.model3.json"
        private const val PARALLEL = 4
        private val json = Json { ignoreUnknownKeys = true }

        /** Required by the sample data terms wherever content using the model is published. */
        const val CREDIT = "This content uses sample data owned and copyrighted by Live2D Inc. The sample data are utilized in accordance with terms and conditions set by Live2D Inc."
    }
}
