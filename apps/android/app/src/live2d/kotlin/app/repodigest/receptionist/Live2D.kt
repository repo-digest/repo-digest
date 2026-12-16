package app.repodigest.receptionist

import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.PixelFormat
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.GLUtils
import android.os.SystemClock
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.viewinterop.AndroidView
import app.repodigest.domain.Mood
import com.live2d.sdk.cubism.framework.CubismFramework
import com.live2d.sdk.cubism.framework.math.CubismMatrix44
import com.live2d.sdk.cubism.framework.rendering.android.CubismShaderAndroid
import java.io.File
import java.util.concurrent.atomic.AtomicReference
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10

/** The Live2D receptionist, rendered natively with the Cubism SDK for Java. */
object Live2D {
    /** Her moods, as the model's own expressions (the exp3.json files under mao/expressions). */
    private val EXPRESSION = mapOf(
        Mood.Smile to "exp_01", // neutral
        Mood.Happy to "exp_02", // eye smile
        Mood.Wink to "exp_04", // sparkling eye smile
        Mood.Worried to "exp_05", // sad brows, mouth corners down
        Mood.Surprised to "exp_07", // wide eyes, small pupils
    )

    private var started = false

    @Synchronized
    private fun startFramework(context: Context) {
        if (started) return
        val assets = context.applicationContext.assets
        CubismFramework.startUp(CubismFramework.Option().apply {
            // Model files are absolute paths in app storage; the Framework's shaders are its own assets.
            loadFileFunction = com.live2d.sdk.cubism.framework.ICubismLoadFileFunction { path ->
                runCatching { if (path.startsWith("/")) File(path).readBytes() else assets.open(path).use { it.readBytes() } }.getOrNull()
            }
            setLogFunction { Log.d("Live2D", it) }
        })
        started = true
    }

    @Composable
    fun Portrait(modelJson: File, mood: Mood, lineId: Int, talking: Boolean, animate: Boolean, onFail: (String) -> Unit, modifier: Modifier) {
        val stage = remember(modelJson) { AtomicReference<Stage?>(null) }
        AndroidView(
            factory = { context ->
                startFramework(context)
                Stage(context, modelJson.parentFile!!, animate, onFail).also(stage::set)
            },
            modifier = modifier,
        )
        LaunchedEffect(lineId) { stage.get()?.say(mood, lineId) }
        LaunchedEffect(talking) { stage.get()?.setTalking(talking) }
        DisposableEffect(Unit) { onDispose { stage.get()?.release() } }
    }

    private class Stage(context: Context, private val dir: File, private val animate: Boolean, private val onFail: (String) -> Unit) : GLSurfaceView(context) {
        private val renderer = StageRenderer()

        init {
            setEGLContextClientVersion(2)
            setEGLConfigChooser(8, 8, 8, 8, 16, 8)
            holder.setFormat(PixelFormat.TRANSLUCENT)
            setZOrderOnTop(true)
            preserveEGLContextOnPause = true
            setRenderer(renderer)
            renderMode = if (animate) RENDERMODE_CONTINUOUSLY else RENDERMODE_WHEN_DIRTY
        }

        override fun onAttachedToWindow() {
            super.onAttachedToWindow()
            // The surface only comes with the window's next layout pass. With animations off nothing else
            // asks for one, so she stayed blank after downloading until something on screen changed.
            post { requestLayout() }
        }

        fun say(mood: Mood, lineId: Int) = queueEvent {
            // The first line usually arrives before the model has loaded: keep its mood for when it has.
            renderer.mood = mood
            val model = renderer.model ?: return@queueEvent
            model.express(EXPRESSION.getValue(mood))
            // A new line gets a gesture; the variety comes from the line, so it's deterministic.
            if (animate && lineId > 0) model.gesture(if (mood == Mood.Surprised) 3 + lineId % 3 else lineId % 3)
            requestRender()
        }

        fun setTalking(talking: Boolean) = queueEvent { renderer.model?.talking = talking && animate }

        fun release() = queueEvent {
            renderer.model?.release()
            renderer.model = null
        }

        private inner class StageRenderer : Renderer {
            var model: MaoModel? = null
            var mood: Mood? = null
            private var last = 0L
            private val projection = CubismMatrix44.create()

            override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
                try {
                    if (!CubismFramework.isInitialized()) CubismFramework.initialize()
                    CubismShaderAndroid.deleteInstance() // reload shaders into this context
                    if (model == null) model = MaoModel(dir).apply { load(); mood?.let { express(EXPRESSION.getValue(it)) } }
                    last = SystemClock.elapsedRealtime()
                } catch (e: Throwable) {
                    Log.w("Live2D", "load failed", e)
                    post { onFail(e.message ?: e.javaClass.simpleName) }
                }
            }

            override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
                GLES20.glViewport(0, 0, width, height)
                val m = model ?: return
                try {
                    m.attachRenderer(width, height, ::texture)
                } catch (e: Throwable) {
                    Log.w("Live2D", "renderer failed", e)
                    post { onFail(e.message ?: e.javaClass.simpleName) }
                    return
                }
                // Frame her bust: from just under the top of her hat down to her chest, as fractions of
                // the model's height (the model spans y = 1 at the top to y = -1 at the bottom)...
                val top = 1f - 2f * FRAME_TOP
                val bottom = top - 2f * FRAME_BUST
                val aspect = width.toFloat() / height
                // ...but never so close that her hat brim (FRAME_WIDTH of the canvas) is cut off at the sides.
                val scale = minOf(2f / (top - bottom), aspect / (FRAME_WIDTH * m.aspect))
                projection.loadIdentity()
                projection.scale(scale / aspect, scale)
                // Keep her hat's top where the bust framing puts it, so a narrower dock shows more of her body.
                projection.translateY(1f - top * scale)
            }

            override fun onDrawFrame(gl: GL10?) {
                GLES20.glClearColor(0f, 0f, 0f, 0f)
                GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT or GLES20.GL_STENCIL_BUFFER_BIT)
                val m = model ?: return
                val now = SystemClock.elapsedRealtime()
                val dt = ((now - last) / 1000f).coerceIn(0f, 0.1f)
                last = now
                GLES20.glEnable(GLES20.GL_BLEND)
                GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
                m.update(if (animate) dt else 0f)
                m.draw(projection)
            }

            private fun texture(path: String): Int {
                val bitmap = BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inPremultiplied = false })
                    ?: error("couldn't read ${File(path).name}")
                val ids = IntArray(1)
                GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
                GLES20.glGenTextures(1, ids, 0)
                GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, ids[0])
                GLUtils.texImage2D(GLES20.GL_TEXTURE_2D, 0, bitmap, 0)
                GLES20.glGenerateMipmap(GLES20.GL_TEXTURE_2D)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR_MIPMAP_LINEAR)
                GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
                bitmap.recycle()
                return ids[0]
            }
        }
    }

    /** What's cut off above her hat, and how much of her the dock shows, as fractions of her height. */
    private const val FRAME_TOP = 0.05f
    private const val FRAME_BUST = 0.38f
    private const val FRAME_WIDTH = 0.62f
}
