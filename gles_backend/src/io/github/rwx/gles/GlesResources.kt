package io.github.rwx.gles

import android.opengl.GLES20
import com.corrodinggames.rts.R
import com.corrodinggames.rts.gameFramework.graphics.Texture
import org.jetbrains.skia.Image
import java.io.ByteArrayInputStream
import javax.imageio.ImageIO

/** 管理 GPU 纹理生命周期与导入。 */
class GlesResources(private val readAsset: (String) -> ByteArray?) : AutoClosed {
    private val live = HashSet<GlesTexture>()
    private var nextId = 1
    var closed = false
        private set

    fun create(width: Int, height: Int, alpha: Boolean): GlesTexture {
        check(!closed)
        val ids = IntArray(1)
        GLES20.glGenTextures(1, ids, 0)
        val t = GlesTexture(ids[0], width, height, this)
        live.add(t)
        return t
    }

    fun release(t: GlesTexture) {
        if (live.remove(t)) {
            GLES20.glDeleteTextures(1, intArrayOf(t.texId), 0)
        }
    }

    fun decode(bytes: ByteArray, name: String? = null): GlesTexture {
        // 用 Skia 解码 PNG/JPG（笔上已有的 skiko），读回 ARGB 后上传
        val img = try { Image.makeFromEncoded(bytes) } catch (_: Exception) { return fallback }
        val w = img.width; val h = img.height
        val t = create(w, h, !img.isOpaque)
        val info = org.jetbrains.skia.ImageInfo(w, h, org.jetbrains.skia.ColorType.BGRA_8888,
            org.jetbrains.skia.ColorAlphaType.PREMUL, null)
        val bmp = org.jetbrains.skia.Bitmap()
        bmp.allocPixels(info)
        val ok = img.readPixels(bmp)
        img.close()
        if (ok) {
            val pix = bmp.readPixels(info, w * 4, 0, 0)
            bmp.close()
            if (pix != null) {
                val argb = IntArray(w * h)
                for (i in 0 until w * h) {
                    val o = i * 4
                    argb[i] = ((pix[o+3].toInt() and 255) shl 24) or
                        ((pix[o+2].toInt() and 255) shl 16) or
                        ((pix[o+1].toInt() and 255) shl 8) or
                        (pix[o].toInt() and 255)
                }
                t.setCommittedArgbPixels(argb)
                t.upload()
            }
        }
        t.setSourceName(name)
        return t
    }

    fun drawable(id: Int): GlesTexture {
        val name = drawableNames[id] ?: return fallback
        for (prefix in listOf("drawable/", "assets/drawable/"))
            for (ext in listOf(".png", ".9.png", ".jpg", ".jpeg")) {
                readAsset("$prefix$name$ext")?.let { return decode(it, "$prefix$name$ext") }
            }
        return fallback
    }

    val fallback: GlesTexture by lazy {
        create(2, 2, false).apply {
            setCommittedArgbPixels(intArrayOf(-0xff01, -0x1000000, -0x1000000, -0xff01))
            setSourceName("missing-image"); upload()
        }
    }

    fun resolve(texture: Texture): GlesTexture {
        if (texture is GlesTexture) return texture
        val src = texture.resolvedTexture()
        if (src !== texture) return resolve(src)
        val t = create(texture.width(), texture.height(), texture.m)
        texture.argbPixelsCopy?.let {
            t.setCommittedArgbPixels(it)
            t.setPremultipliedAlpha(texture.usesPremultipliedAlpha())
            t.upload()
        }
        return t
    }

    override fun close() {
        if (closed) return
        closed = true
        live.toList().forEach { if (!it.closed) { GLES20.glDeleteTextures(1, intArrayOf(it.texId), 0) } }
        live.clear()
    }

    private companion object {
        val drawableNames by lazy { R.drawable::class.java.fields.associate { it.getInt(null) to it.name } }
    }
}

interface AutoClosed { fun close() }
