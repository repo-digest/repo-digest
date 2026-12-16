// Niziiro Mao, a Live2D Inc. sample model, driven by the Cubism SDK for Java. Licensed: neither the SDK nor
// the model is in this repo (see apps/android/live2d-sdk.md); the model is downloaded per device.
package app.repodigest.receptionist

import com.live2d.sdk.cubism.framework.CubismDefaultParameterId.ParameterId
import com.live2d.sdk.cubism.framework.CubismFramework
import com.live2d.sdk.cubism.framework.CubismModelSettingJson
import com.live2d.sdk.cubism.framework.ICubismModelSetting
import com.live2d.sdk.cubism.framework.effect.CubismBreath
import com.live2d.sdk.cubism.framework.effect.CubismEyeBlink
import com.live2d.sdk.cubism.framework.id.CubismId
import com.live2d.sdk.cubism.framework.math.CubismMatrix44
import com.live2d.sdk.cubism.framework.model.CubismUserModel
import com.live2d.sdk.cubism.framework.motion.ACubismMotion
import com.live2d.sdk.cubism.framework.motion.CubismBreathUpdater
import com.live2d.sdk.cubism.framework.motion.CubismExpressionUpdater
import com.live2d.sdk.cubism.framework.motion.CubismEyeBlinkUpdater
import com.live2d.sdk.cubism.framework.motion.CubismMotion
import com.live2d.sdk.cubism.framework.motion.CubismPhysicsUpdater
import com.live2d.sdk.cubism.framework.motion.CubismPoseUpdater
import com.live2d.sdk.cubism.framework.rendering.android.CubismRendererAndroid
import java.io.File
import kotlin.math.abs
import kotlin.math.sin

class MaoModel(private val dir: File) : CubismUserModel() {
    private lateinit var setting: ICubismModelSetting
    private val expressions = HashMap<String, ACubismMotion>()
    private val motions = HashMap<String, CubismMotion>()
    private val ids = CubismFramework.getIdManager()
    private val angleX: CubismId = ids.getId(ParameterId.ANGLE_X.id)
    private val angleY: CubismId = ids.getId(ParameterId.ANGLE_Y.id)
    private val angleZ: CubismId = ids.getId(ParameterId.ANGLE_Z.id)
    private val bodyAngleX: CubismId = ids.getId(ParameterId.BODY_ANGLE_X.id)
    private val eyeBallX: CubismId = ids.getId(ParameterId.EYE_BALL_X.id)
    private val eyeBallY: CubismId = ids.getId(ParameterId.EYE_BALL_Y.id)
    private val lipSyncIds = ArrayList<CubismId>()
    private val eyeBlinkIds = ArrayList<CubismId>()
    private var motionUpdated = false
    private var time = 0f

    /** Mouth movement while a line types out. */
    @Volatile var talking = false

    private fun bytes(path: String) = File(dir, path).readBytes()

    /** Load everything from the model's folder. Call on the GL thread, with the framework initialised. */
    fun load() {
        setting = CubismModelSettingJson(bytes(AvatarAssets.MODEL_FILE))
        loadModel(bytes(setting.modelFileName), true)
        for (i in 0 until setting.expressionCount) expressions[setting.getExpressionName(i)] = loadExpression(bytes(setting.getExpressionFileName(i)))
        if (expressions.isNotEmpty()) updateScheduler.addUpdatableList(CubismExpressionUpdater(expressionManager))
        setting.poseFileName.takeIf { it.isNotEmpty() }?.let { loadPose(bytes(it)); updateScheduler.addUpdatableList(CubismPoseUpdater(pose)) }
        setting.physicsFileName.takeIf { it.isNotEmpty() }?.let { loadPhysics(bytes(it)); updateScheduler.addUpdatableList(CubismPhysicsUpdater(physics)) }
        for (i in 0 until setting.eyeBlinkParameterCount) eyeBlinkIds += setting.getEyeBlinkParameterId(i)
        for (i in 0 until setting.lipSyncParameterCount) lipSyncIds += setting.getLipSyncParameterId(i)
        if (eyeBlinkIds.isNotEmpty()) {
            eyeBlink = CubismEyeBlink.create(setting)
            updateScheduler.addUpdatableList(CubismEyeBlinkUpdater({ motionUpdated }, eyeBlink))
        }
        breath = CubismBreath.create().apply {
            parameters = listOf(
                CubismBreath.BreathParameterData(angleX, 0f, 15f, 6.5345f, 0.5f),
                CubismBreath.BreathParameterData(angleY, 0f, 8f, 3.5345f, 0.5f),
                CubismBreath.BreathParameterData(angleZ, 0f, 10f, 5.5345f, 0.5f),
                CubismBreath.BreathParameterData(bodyAngleX, 0f, 4f, 15.5345f, 0.5f),
                CubismBreath.BreathParameterData(ids.getId(ParameterId.BREATH.id), 0.5f, 0.5f, 3.2345f, 0.5f),
            )
        }
        updateScheduler.addUpdatableList(CubismBreathUpdater(breath))
        updateScheduler.sortUpdatableList()
        for (g in 0 until setting.motionGroupCount) {
            val group = setting.getMotionGroupName(g)
            for (i in 0 until setting.getMotionCount(group)) {
                val motion = loadMotion(bytes(setting.getMotionFileName(group, i))) ?: continue
                setting.getMotionFadeInTimeValue(group, i).takeIf { it >= 0 }?.let { motion.fadeInTime = it }
                setting.getMotionFadeOutTimeValue(group, i).takeIf { it >= 0 }?.let { motion.fadeOutTime = it }
                motion.setEffectIds(eyeBlinkIds, lipSyncIds)
                motions["${group}_$i"] = motion
            }
        }
        model.saveParameters()
        motionManager.stopAllMotions()
    }

    /** Fresh renderer and textures for a (new) GL context. */
    fun attachRenderer(width: Int, height: Int, textures: (String) -> Int) {
        deleteRenderer()
        setupRenderer(CubismRendererAndroid.create(width, height))
        for (i in 0 until setting.textureCount) {
            val file = setting.getTextureFileName(i).takeIf { it.isNotEmpty() } ?: continue
            this.getRenderer<CubismRendererAndroid>().bindTexture(i, textures(File(dir, file).path))
        }
        this.getRenderer<CubismRendererAndroid>().isPremultipliedAlpha(false)
    }

    /** Canvas width over height; the model spans x = -aspect..aspect when y spans -1..1. */
    val aspect: Float get() = model.canvasWidth / model.canvasHeight

    fun express(name: String) {
        expressions[name]?.let { expressionManager.startMotion(it) }
    }

    /** A gesture from the unnamed group, over whatever idles. */
    fun gesture(index: Int) {
        val motion = motions["_$index"] ?: return
        if (motionManager.reserveMotion(PRIORITY_NORMAL)) motionManager.startMotionPriority(motion, PRIORITY_NORMAL)
    }

    /** Look toward a point, each axis in -1..1. */
    fun lookAt(x: Float, y: Float) = dragManager.set(x, y)

    fun update(dt: Float) {
        time += dt
        dragManager.update(dt)
        model.loadParameters()
        motionUpdated = if (motionManager.isFinished) {
            motions["Idle_0"]?.let { if (motionManager.reserveMotion(PRIORITY_IDLE)) motionManager.startMotionPriority(it, PRIORITY_IDLE) }
            false
        } else motionManager.updateMotion(model, dt)
        model.saveParameters()
        model.addParameterValue(angleX, dragManager.x * 30f)
        model.addParameterValue(angleY, dragManager.y * 30f)
        model.addParameterValue(angleZ, dragManager.x * dragManager.y * -30f)
        model.addParameterValue(bodyAngleX, dragManager.x * 10f)
        model.addParameterValue(eyeBallX, dragManager.x)
        model.addParameterValue(eyeBallY, dragManager.y)
        updateScheduler.onLateUpdate(model, dt)
        // A syllable-ish open and close while she talks.
        val mouth = if (talking) abs(sin(time * 14f)) * 0.8f else 0f
        for (id in lipSyncIds) model.setParameterValue(id, mouth, 0.8f)
        model.update()
    }

    fun draw(projection: CubismMatrix44) {
        val mvp = CubismMatrix44.create(projection)
        CubismMatrix44.multiply(modelMatrix.array, mvp.array, mvp.array)
        getRenderer<CubismRendererAndroid>().setMvpMatrix(mvp)
        getRenderer<CubismRendererAndroid>().drawModel()
    }

    fun release() = delete()

    private companion object {
        const val PRIORITY_IDLE = 1
        const val PRIORITY_NORMAL = 2
    }
}
