package io.github.rwx.gles

import android.opengl.GLES20
import com.corrodinggames.rts.gameFramework.graphics.*
import com.corrodinggames.rts.gameFramework.utility.AssetInputStream
import io.github.rwx.geometry.Rect
import io.github.rwx.geometry.RectF
import io.github.rwx.render.GpuGraphicsEngine
import io.github.rwx.render.canvas.*
import java.io.File
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.locks.Lock
import kotlin.math.*

/**
 * 纯 GLES 渲染后端：所有绘制走 Mali GPU，纹理常驻显存。
 * 每帧：GLES 画进 FBO → readPixels 到 SHM → 宿主合成（与 SDK present_gl_fbo 相同机制）。
 */
class GlesGraphicsEngine(
    private val resources: GlesResources,
    private val shader: GlesShader,
) : GpuGraphicsEngine, AutoCloseable {
    private var viewportW = 1
    private var viewportH = 1
    private var closed = false

    // 变换矩阵（列主序 mat4）
    private var mat = FloatArray(16).also { it[0]=1f; it[5]=1f; it[10]=1f; it[15]=1f }
    private val matStack = ArrayDeque<FloatArray>()
    // viewport 投影
    private var proj = FloatArray(16)
    private var projDirty = true

    // 顶点批处理：每个顶点 x,y,u,v,r,g,b,a (8 float)
    private var verts = FloatArray(8 * 4096)
    private var vcount = 0
    private var curTex = -1
    private var curColor = 0xffffffff.toInt()
    private var alphaTest = false

    override fun backendCapabilities() = GraphicsBackendCapabilities(
        supportsLayerBufferPreRendering = true,
        supportsSmoothFogLayerBuffers = true,
    )

    override fun supportsShaderEffects(): Boolean = false

    override fun beginFrame(w: Int, h: Int) {
        viewportW = w; viewportH = h
        GLES20.glViewport(0, 0, w, h)
        GLES20.glDisable(GLES20.GL_SCISSOR_TEST)
        // 正交投影：屏幕坐标 (0,0) 左上，(w,h) 右下 → NDC
        proj = floatArrayOf(
            2f/w, 0f, 0f, 0f,
            0f, -2f/h, 0f, 0f,
            0f, 0f, -1f, 0f,
            -1f, 1f, 0f, 1f,
        )
        mat = FloatArray(16).also { it[0]=1f; it[5]=1f; it[10]=1f; it[15]=1f }
        matStack.clear()
        projDirty = true
        GLES20.glClearColor(0f,0f,0f,0f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
        GLES20.glEnable(GLES20.GL_BLEND)
        GLES20.glBlendFunc(GLES20.GL_SRC_ALPHA, GLES20.GL_ONE_MINUS_SRC_ALPHA)
        GLES20.glUseProgram(shader.program)
        GLES20.glActiveTexture(GLES20.GL_TEXTURE0)
        bindTexture(0)
    }

    override fun endFrame() { flush() }

    /** 把当前批次刷给 GPU。 */
    fun flush() {
        if (vcount == 0) return
        if (projDirty) {
            GLES20.glUniformMatrix4fv(shader.uMvp, 1, false, proj, 0)
            // 变换矩阵叠加到投影
            val mvp = mul(proj, mat)
            GLES20.glUniformMatrix4fv(shader.uMvp, 1, false, mvp, 0)
            projDirty = false
        } else {
            GLES20.glUniformMatrix4fv(shader.uMvp, 1, false, mul(proj, mat), 0)
        }
        val bb = ByteBuffer.allocateDirect(vcount * 8 * 4).order(ByteOrder.nativeOrder())
        for (i in 0 until vcount * 8) bb.putFloat(verts[i])
        bb.flip()
        GLES20.glUseProgram(shader.program)
        val stride = 8 * 4
        GLES20.glVertexAttribPointer(shader.aPos, 2, GLES20.GL_FLOAT, false, stride, slice(bb, 0))
        GLES20.glVertexAttribPointer(shader.aUv, 2, GLES20.GL_FLOAT, false, stride, slice(bb, 8))
        GLES20.glVertexAttribPointer(shader.aColor, 4, GLES20.GL_FLOAT, false, stride, slice(bb, 16))
        GLES20.glEnableVertexAttribArray(shader.aPos)
        GLES20.glEnableVertexAttribArray(shader.aUv)
        GLES20.glEnableVertexAttribArray(shader.aColor)
        GLES20.glUniform1i(shader.uTex, 0)
        GLES20.glUniform1f(shader.uUseTex, if (curTex > 0) 1f else 0f)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, vcount)
        vcount = 0
    }

    private fun slice(bb: ByteBuffer, byteOff: Int): ByteBuffer {
        val d = bb.duplicate(); d.position(byteOff); return d.slice()
    }

    private fun mul(a: FloatArray, b: FloatArray): FloatArray {
        val r = FloatArray(16)
        for (c in 0..3) for (row in 0..3) {
            var s = 0f
            for (k in 0..3) s += a[k*4+row] * b[c*4+k]
            r[c*4+row] = s
        }
        return r
    }

    private fun bindTexture(id: Int) {
        if (curTex == id) return
        flush()
        curTex = id
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, id)
    }

    private fun ensure(cap: Int) {
        if (vcount * 8 + cap <= verts.size) return
        val n = FloatArray(max(verts.size * 2, vcount * 8 + cap))
        System.arraycopy(verts, 0, n, 0, vcount * 8)
        verts = n
    }

    private fun colorOf(paint: Paint?, override: Int? = null): Int {
        val c = override ?: paint?.e() ?: 0xffffffff.toInt()
        return c
    }

    private fun pushQuad(x0:Float,y0:Float,x1:Float,y1:Float,u0:Float,v0:Float,u1:Float,v1:Float,color:Int) {
        ensure(48)
        fun vtx(x:Float,y:Float,u:Float,v:Float) {
            verts[vcount*8]=x; verts[vcount*8+1]=y; verts[vcount*8+2]=u; verts[vcount*8+3]=v
            val a=(color ushr 24)/255f; val r=((color ushr 16)and 255)/255f
            val g=((color ushr 8)and 255)/255f; val b=(color and 255)/255f
            verts[vcount*8+4]=r; verts[vcount*8+5]=g; verts[vcount*8+6]=b; verts[vcount*8+7]=a
            vcount++
        }
        vtx(x0,y0,u0,v0); vtx(x1,y0,u1,v0); vtx(x0,y1,u0,v1)
        vtx(x0,y1,u0,v1); vtx(x1,y0,u1,v0); vtx(x1,y1,u1,v1)
    }

    // ---- 纹理绘制 ----
    private fun drawTex(t: GlesTexture, sx:Float,sy:Float,sw:Float,sh:Float,
                        dx:Float,dy:Float,dw:Float,dh:Float, paint: Paint?) {
        if (dx >= dy) {} // no-op guard placeholder
        t.upload()
        bindTexture(t.texId)
        val c = colorOf(paint)
        // 源像素坐标 → UV（GLES 纹理原点在左下，v 翻转）
        val u0 = sx / t.texW; val u1 = (sx+sw) / t.texW
        val v0 = 1f - sy / t.texH; val v1 = 1f - (sy+sh) / t.texH
        pushQuad(dx,dy,dx+dw,dy+dh, u0,v1,u1,v0, c)
    }

    override fun a(texture: Texture?, f: Float, f2: Float, f3: Float, paint: Paint?) {
        texture ?: return
        val r = rotationMatrix(f3 + 90f, f, f2)
        pushMat(r); a(texture, f, f2, paint); popMat()
    }

    override fun a(texture: Texture?, rect: Rect?, f: Float, f2: Float, f3: Float, paint: Paint?) {
        texture ?: return; rect ?: return
        val r = rotationMatrix(f3 + 90f, f, f2)
        pushMat(r)
        a(texture, rect, RectF(f - rect.width()/2f, f2 - rect.height()/2f,
                               f + rect.width()/2f, f2 + rect.height()/2f), paint)
        popMat()
    }

    override fun a(texture: Texture?, rect: Rect?, rect2: Rect?, paint: Paint?) {
        if (texture == null || rect2 == null) return
        drawResolved(texture, rect, rect2.a.toFloat(), rect2.b.toFloat(), rect2.c.toFloat(), rect2.d.toFloat(), paint)
    }

    override fun a(texture: Texture?, rect: Rect?, rectF: RectF?, paint: Paint?) {
        if (texture == null || rectF == null) return
        drawResolved(texture, rect, rectF.a, rectF.b, rectF.c, rectF.d, paint)
    }

    override fun a(texture: Texture?, f: Float, f2: Float, paint: Paint?) {
        texture ?: return
        val t = resources.resolve(texture)
        drawTex(t, 0f,0f,t.texW.toFloat(),t.texH.toFloat(), f - t.t, f2 - t.u, t.texW.toFloat(), t.texH.toFloat(), paint)
    }

    override fun a(texture: Texture?, f: Float, f2: Float, paint: Paint?, f3: Float, f4: Float) {
        texture ?: return
        val r = rotationMatrix(if (f3 == 0f) 0f else f3 + 90f, f, f2)
        pushMat(r); a(f4,f4,f,f2); b(texture,f,f2,paint); popMat()
    }

    override fun b(texture: Texture?, f: Float, f2: Float, paint: Paint?) {
        texture ?: return
        val t = resources.resolve(texture)
        drawTex(t, 0f,0f,t.texW.toFloat(),t.texH.toFloat(), f, f2, t.width().toFloat(), t.height().toFloat(), paint)
    }

    override fun b(texture: Texture?, rect: Rect?, rect2: Rect?, paint: Paint?) = a(texture, rect, rect2, paint)

    private fun drawResolved(texture: Texture, source: Rect?, l:Float,t:Float,r:Float,b:Float, paint: Paint?) {
        val tex = resources.resolve(texture)
        val sl = source?.a?.toFloat() ?: 0f
        val st = source?.b?.toFloat() ?: 0f
        val sr = source?.c?.toFloat() ?: tex.texW.toFloat()
        val sb = source?.d?.toFloat() ?: tex.texH.toFloat()
        if (sl>=sr || st>=sb || l>=r || t>=b) return
        drawTex(tex, sl,st,sr-sl,sb-st, l,t,r-l,b-t, paint)
    }

    override fun a(texture: Texture?, rect: Rect?, paint: Paint?) = a(texture, rect, paint, 0,0,0,0)
    override fun a(texture: Texture?, rect: Rect?, paint: Paint?, i: Int, i2: Int, i3: Int, i4: Int) {
        if (texture==null || rect==null) return
        tile(texture, rect.a.toFloat(),rect.b.toFloat(),rect.c.toFloat(),rect.d.toFloat(), paint, i.toFloat(),i2.toFloat())
    }
    override fun a(texture: Texture?, rectF: RectF?, paint: Paint?, f: Float, f2: Float, i: Int, i2: Int) {
        if (texture==null || rectF==null) return
        tile(texture, rectF.a,rectF.b,rectF.c,rectF.d, paint, f, f2)
    }

    private fun tile(texture: Texture, l:Float,t:Float,r:Float,b:Float, paint: Paint?, ox:Float, oy:Float) {
        val tex = resources.resolve(texture)
        val tw = tex.texW.toFloat(); val th = tex.texH.toFloat()
        if (tw<=0||th<=0) return
        val sx = if (ox==0f) 0f else ox; val sy = if (oy==0f) 0f else oy
        var y = t - sy
        while (y < b) {
            var x = l - sx
            while (x < r) {
                drawTex(tex, 0f,0f,tw,th, x,y,tw,th, paint)
                x += tw
            }
            y += th
        }
    }

    // ---- 颜色/矩形/线 ----
    override fun b(i: Int) = a(i, CanvasBlendMode.SourceOver)
    override fun a(i: Int, mode: CanvasBlendMode?) {
        val c = i
        flush()
        GLES20.glClearColor(((c ushr 16)and 255)/255f, ((c ushr 8)and 255)/255f, (c and 255)/255f, ((c ushr 24)and 255)/255f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT)
    }

    override fun a(rect: Rect?, paint: Paint?) {
        rect ?: return
        fillRect(rect.a.toFloat(),rect.b.toFloat(),rect.c.toFloat(),rect.d.toFloat(), colorOf(paint))
    }
    override fun b(rect: Rect?, paint: Paint?) = a(rect, paint)
    override fun a(rectF: RectF?, paint: Paint?) {
        rectF ?: return
        fillRect(rectF.a,rectF.b,rectF.c,rectF.d, colorOf(paint))
    }
    override fun c(rect: Rect?, paint: Paint?) {
        rect ?: return
        fillRect(rect.a.toFloat(),rect.b.toFloat(),rect.a.toFloat()+rect.c.toFloat(),rect.b.toFloat()+rect.d.toFloat(), colorOf(paint))
    }

    private fun fillRect(l:Float,t:Float,r:Float,b:Float,color:Int) {
        bindTexture(0)
        pushQuad(l,t,r,b, 0f,0f,0f,0f, color)
    }

    override fun a(f: Float, f2: Float, f3: Float, paint: Paint?) {
        // 圆：用 trianble fan 近似（12 段）
        bindTexture(0)
        val c = colorOf(paint); val seg = 12
        ensure((seg+2)*8)
        for (i in 0 until seg) {
            val a0 = 2f*PI*i/seg; val a1=2f*PI*(i+1)/seg
            vtxRaw(f,f2, 0f,0f,c)
            vtxRaw(f+cos(a0).toFloat()*f3, f2+sin(a0).toFloat()*f3, 0f,0f,c)
            vtxRaw(f+cos(a1).toFloat()*f3, f2+sin(a1).toFloat()*f3, 0f,0f,c)
        }
    }
    override fun b(f: Float, f2: Float, f3: Float, paint: Paint?) = a(f,f2,f3,paint)

    override fun a(fArr: FloatArray?, i: Int, i2: Int, paint: Paint?) {
        fArr ?: return
        bindTexture(0); val c = colorOf(paint)
        var k=i; while(k+1<i+i2){ vtxRaw(fArr[k],fArr[k+1],0f,0f,c); k+=2 }
    }

    override fun a(f: Float, f2: Float, f3: Float, f4: Float, paint: Paint?) {
        bindTexture(0); val c=colorOf(paint)
        vtxRaw(f,f2,0f,0f,c); vtxRaw(f3,f4,0f,0f,c)
    }

    private fun vtxRaw(x:Float,y:Float,u:Float,v:Float,color:Int) {
        ensure(8)
        verts[vcount*8]=x; verts[vcount*8+1]=y; verts[vcount*8+2]=u; verts[vcount*8+3]=v
        val a=(color ushr 24)/255f; verts[vcount*8+4]=((color ushr 16)and 255)/255f
        verts[vcount*8+5]=((color ushr 8)and 255)/255f; verts[vcount*8+6]=(color and 255)/255f; verts[vcount*8+7]=a
        vcount++
    }

    // ---- 文本（Skia 字形 → 纹理图集，一次上传后常驻 GPU） ----
    private val textRenderer by lazy { GlesTextRenderer(resources).also { tr ->
        tr.drawHook = { tex, x, y, w, h, color ->
            bindTexture(tex.texId)
            pushQuad(x, y, x+w, y+h, 0f,0f,1f,1f, color)
        }
    } }

    override fun a(str: String?, f: Float, f2: Float, paint: Paint?, paint2: Paint?, f3: Float) {
        str ?: return
        // 描边：先画背景矩形，再画文字
        if (str.isNotEmpty()) textRenderer.drawText(str, f, f2, paint)
    }
    override fun a(str: String?, f: Float, f2: Float, paint: Paint?) {
        str ?: return
        textRenderer.drawText(str, f, f2, paint)
    }
    override fun b(str: String?, paint: Paint?): Int = textRenderer.measure(str, paint)
    override fun a(str: String?, paint: Paint?): Int = b(str, paint)

    // ---- 变换 ----
    override fun i() { matStack.addLast(mat.copyOf()) }
    override fun j() { if (matStack.isNotEmpty()) mat = matStack.removeLast() }
    override fun k() = i()
    override fun l() = j()
    override fun a(f: Float, f2: Float, f3: Float) {
        // 旋转（度）+ 平移：concat
        val ang = Math.toRadians(f.toDouble()); val c=cos(ang).toFloat(); val s=sin(ang).toFloat()
        val m = floatArrayOf(c,s,0f,0f, -s,c,0f,0f, 0f,0f,1f,0f, f2,f3,0f,1f)
        mat = mul(mat, m)
    }
    override fun a(f: Float, f2: Float) { if(f!=1f||f2!=1f) mat = mul(mat, floatArrayOf(f,0f,0f,0f, 0f,f2,0f,0f, 0f,0f,1f,0f, 0f,0f,0f,1f)) }
    override fun a(f: Float, f2: Float, f3: Float, f4: Float) {
        if (f==1f&&f2==1f&&f3.isFinite()&&f4.isFinite()) return
        mat = mul(mat, floatArrayOf(f,0f,0f,0f, 0f,f2,0f,0f, 0f,0f,1f,0f, f3-f*f3, f4-f2*f4, 0f,1f))
    }
    override fun b(f: Float, f2: Float) { if(f!=0f||f2!=0f) mat = mul(mat, floatArrayOf(1f,0f,0f,0f, 0f,1f,0f,0f, 0f,0f,1f,0f, f,f2,0f,1f)) }

    private fun pushMat(m: FloatArray) { matStack.addLast(mat); mat = mul(mat, m) }
    private fun popMat() { if (matStack.isNotEmpty()) mat = matStack.removeLast() }

    private fun rotationMatrix(angleDeg: Float, x: Float, y: Float): FloatArray {
        val a = Math.toRadians((angleDeg + 90f).toDouble())
        val c = cos(a).toFloat(); val s = sin(a).toFloat()
        return floatArrayOf(c,s,0f,0f, -s,c,0f,0f, 0f,0f,1f,0f, x,y,0f,1f)
    }

    // ---- 裁剪/生命周期 ----
    override fun a(z: Boolean) { checkOpen() }
    override fun a(rect: Rect?) { rect ?: return; scissor(rect.a,rect.b,rect.c,rect.d) }
    override fun a(rectF: RectF?) { rectF ?: return; scissor(rectF.a.toInt(),rectF.b.toInt(),rectF.c.toInt(),rectF.d.toInt()) }
    private fun scissor(l:Int,t:Int,r:Int,b:Int) {
        flush(); GLES20.glEnable(GLES20.GL_SCISSOR_TEST)
        GLES20.glScissor(l, viewportH-b, r-l, b-t)
    }
    override fun o() { flush(); GLES20.glClearColor(0f,0f,0f,0f); GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT) }
    override fun p() { flush() }
    override fun q() = close()
    override fun f() = p()
    override fun m(): Int = viewportW
    override fun n(): Int = viewportH
    override fun a(i: Int, i2: Int) { viewportW=i; viewportH=i2 }
    override fun a(lock: Lock?) { lock?.lock() }
    override fun b(lock: Lock?) { lock?.unlock() }
    override fun a(shaderProgram: ShaderProgram?) {}
    override fun r(): Texture = resources.fallback

    override fun b(texture: Texture?): GraphicsEngine = this
    override fun b(texture: Texture?, mode: RenderTargetMode): GraphicsEngine = this

    override fun a(i: Int): Texture = a(i, true)
    override fun a(i: Int, z: Boolean): Texture = resources.drawable(i)
    override fun a(inputStream: InputStream?, z: Boolean): Texture =
        inputStream?.let { resources.decode(it.readBytes(), (it as? AssetInputStream)?.path) } ?: resources.fallback
    override fun a(i: Int, i2: Int, z: Boolean): Texture = resources.create(i,i2,z)
    override fun b(i: Int, i2: Int, z: Boolean): Texture = resources.create(i,i2,z)

    override fun a(texture: Texture?, file: File?) {
        // 调试导出：读回像素写 PNG；用 Skia 编码
        if (texture == null || file == null) return
        val t = resources.resolve(texture)
        flush()
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, t.texId)
        val buf = ByteBuffer.allocateDirect(t.texW*t.texH*4).order(ByteOrder.nativeOrder())
        GLES20.glReadPixels(0,0,t.texW,t.texH,GLES20.GL_RGBA,GLES20.GL_UNSIGNED_BYTE,buf)
        val bytes = ByteArray(t.texW*t.texH*4); buf.get(bytes)
        val img = org.jetbrains.skia.Image.makeRaster(
            org.jetbrains.skia.ImageInfo(t.texW,t.texH,org.jetbrains.skia.ColorType.RGBA_8888,org.jetbrains.skia.ColorAlphaType.UNPREMUL,null),
            bytes, t.texW*4)
        val data = img.encodeToData(org.jetbrains.skia.EncodedImageFormat.PNG)
        if (data!=null) file.writeBytes(data.bytes)
        img.close()
    }

    private fun checkOpen() { check(!closed) { "Renderer closed" } }

    override fun close() {
        if (closed) return
        closed = true
        resources.close()
    }
}
