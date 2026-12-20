package io.github.rwx.gles

import android.opengl.GLES20
import io.github.rwx.render.canvas.Paint as GamePaint
import org.jetbrains.skia.*
import org.jetbrains.skia.Paint as SkiaPaint
import kotlin.math.ceil

/** 文本渲染：把每个 (文字,字号,颜色) 光栅化成一张 Skia 纹理，上传 GPU 后缓存。 */
internal class GlesTextRenderer(private val resources: GlesResources) {
    private data class Key(val text:String, val size:Int, val color:Int, val bold:Boolean)
    private class Entry(val tex: GlesTexture, val w:Int, val h:Int)
    private val cache = LinkedHashMap<Key, Entry>(256, 0.75f, true)

    fun measure(str: String?, paint: GamePaint?): Int {
        if (str.isNullOrEmpty()) return 0
        val e = entry(str, paint) ?: return 0
        return e.w
    }

    fun drawText(str: String, x: Float, y: Float, paint: GamePaint?) {
        if (str.isEmpty()) return
        val e = entry(str, paint) ?: return
        val tex = e.tex
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, tex.texId)
        // 绘制：直接用 pushQuad 走批次（通过 engine 的公开入口）
        // 这里通过静态 hook 回调 GlesGraphicsEngine 的 quad 绘制
        drawHook?.invoke(tex, x, y, e.w.toFloat(), e.h.toFloat(),
            paint?.e() ?: 0xffffffff.toInt())
    }

    internal var drawHook: ((GlesTexture, Float, Float, Float, Float, Int) -> Unit)? = null

    private fun entry(str: String, paint: GamePaint?): Entry? {
        val size = (paint?.k() ?: 16f).toInt().coerceIn(6, 256)
        val color = paint?.e() ?: 0xffffffff.toInt()
        val bold = paint?.c() == true
        val key = Key(str, size, color, bold)
        cache[key]?.let { return it }
        // 用 Skia 光栅化文字到 bitmap
        val style = if (bold) FontStyle.BOLD else FontStyle.NORMAL
        val typeface = FontMgr.default.legacyMakeTypeface("", style) ?: Typeface.makeEmpty()
        val font = Font(typeface, size.toFloat())
        val textPaint = SkiaPaint().apply { this.color = color; isAntiAlias = true }
        val bounds = font.measureText(str, textPaint)
        val w = ceil(bounds.width).toInt().coerceAtLeast(1) + 4
        val h = ceil(bounds.height).toInt().coerceAtLeast(1) + 4
        val bmp = Bitmap()
        bmp.allocPixels(ImageInfo(w, h, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null))
        val canvas = Canvas(bmp)
        val ascent = font.metrics.ascent
        canvas.drawString(str, 2f, 2f - ascent, font, textPaint)
        val pixels = bmp.readPixels(ImageInfo(w,h,ColorType.BGRA_8888,ColorAlphaType.PREMUL,null), w*4, 0, 0)
        bmp.close()
        val tex = resources.create(w, h, true)
        if (pixels != null) {
            val argb = IntArray(w*h)
            for (i in 0 until w*h) {
                val o=i*4
                val a = (pixels[o+3].toInt() and 255) shl 24
                val rr = (pixels[o+2].toInt() and 255) shl 16
                val gg = (pixels[o+1].toInt() and 255) shl 8
                val bb = pixels[o].toInt() and 255
                argb[i] = a or rr or gg or bb
            }
            tex.setCommittedArgbPixels(argb)
            tex.upload()
        }
        val e = Entry(tex, w, h)
        cache[key] = e
        return e
    }
}
