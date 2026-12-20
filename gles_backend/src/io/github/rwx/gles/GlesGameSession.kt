package io.github.rwx.gles

import com.corrodinggames.rts.gameFramework.GameEngine
import io.github.rwx.PlatformStorage
import java.util.concurrent.atomic.AtomicBoolean

/**
 * GLES 会话容器：持有资源与引擎，帧驱动由 SkiaGameSession.renderGles 负责。
 * FBO 由 Probe 管理，渲染后进 FBO，再 readPixels 到 SHM。
 */
class GlesGameSession(private val storage: PlatformStorage) : AutoCloseable {
    private val closed = AtomicBoolean(false)
    val resources = GlesResources(storage::readAssetBytes)
    val shader = GlesShader()
    val engine = GlesGraphicsEngine(resources, shader)

    @Volatile var gameVisible = false

    override fun close() {
        if (closed.getAndSet(true)) return
        engine.close()
    }
}
