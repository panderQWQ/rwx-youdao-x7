package io.github.rwx.gles

import android.opengl.GLES20
import com.corrodinggames.rts.gameFramework.graphics.Texture
import java.nio.ByteBuffer
import java.nio.ByteOrder

/** 常驻 GPU 显存的纹理：像素只在 revision 变化时上传一次。 */
class GlesTexture(
    val texId: Int,
    val texW: Int,
    val texH: Int,
    private val owner: GlesResources,
) : Texture(), AutoCloseable {
    var uploadedRevision = -1
    var closed = false
        private set

    override fun clone(): GlesTexture = copyTo(texW, texH, true)
    fun copyTo(width: Int, height: Int, copyPixels: Boolean): GlesTexture {
        val result = owner.create(width, height, m)
        result.o = o
        if (copyPixels) {
            val src = argbPixelsCopy ?: return result
            val px = IntArray(width * height)
            val cw = minOf(width, texW); val ch = minOf(height, texH)
            for (y in 0 until ch) System.arraycopy(src, y * texW, px, y * width, cw)
            result.setCommittedArgbPixels(px)
            result.setPremultipliedAlpha(usesPremultipliedAlpha())
        }
        return result
    }

    override fun a(x: Int, y: Int): Int = super.a(x, y)
    override fun a(x: Int, y: Int, color: Int) = super.a(x, y, color)
    override fun p() = super.p()
    override fun o() { close() }
    override fun close() {
        if (closed) return
        closed = true
        owner.release(this)
    }

    /** 把 ARGB IntArray 上传到 GPU。返回是否真的上传了。 */
    fun upload(): Boolean {
        if (closed) return false
        val rev = getPixelRevision()
        if (uploadedRevision == rev) return false
        val pixels = loadPixelsForUpload() ?: return false
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, texId)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_S, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_WRAP_T, GLES20.GL_CLAMP_TO_EDGE)
        GLES20.glPixelStorei(GLES20.GL_UNPACK_ALIGNMENT, 1)
        val bb = ByteBuffer.allocateDirect(texW * texH * 4).order(ByteOrder.nativeOrder())
        bb.clear()
        for (c in pixels) {
            bb.put(((c ushr 16) and 255).toByte())
            bb.put(((c ushr 8) and 255).toByte())
            bb.put((c and 255).toByte())
            bb.put(((c ushr 24) and 255).toByte())
        }
        bb.flip()
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, texW, texH, 0,
            GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, bb)
        uploadedRevision = rev
        return true
    }

    private fun loadPixelsForUpload(): IntArray? {
        argbPixelsCopy?.let { return it }
        return null
    }
}
