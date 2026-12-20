package io.github.rwx.render

import com.corrodinggames.rts.gameFramework.graphics.GraphicsEngine

/**
 * 一个把帧直接画进 GPU FBO 的 GraphicsEngine（不走 Skia Canvas）。
 * 复用 GameSession 的帧驱动/输入/地图加载逻辑，只替换渲染后端。
 */
interface GpuGraphicsEngine : GraphicsEngine {
    fun beginFrame(width: Int, height: Int)
    fun endFrame()
}
