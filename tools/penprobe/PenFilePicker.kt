// 笔上的「文件管理器」：给 RWX 的 PlatformFilePickerHost 提供实现。
// 原版在桌面/安卓上分别用 JFileChooser / SAF 拉起系统选择器；词典笔没有这些，
// 所以我们在画画线程里用 Skia 自绘一个文件浏览器，叠在游戏帧缓冲上。
// 纯 Skia 绘制（不经 Compose）——避免 Compose 弹窗在笔上的 LayingOut 崩溃。
package penprobe

import io.github.rwx.ExternalStorageSelection
import io.github.rwx.PlatformFilePickerHost
import io.github.rwx.PlatformFileSelection
import org.jetbrains.skia.Canvas
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.Data
import org.jetbrains.skia.Font
import org.jetbrains.skia.FontMgr
import org.jetbrains.skia.FontStyle
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.Paint
import org.jetbrains.skia.RRect
import org.jetbrains.skia.Surface
import org.jetbrains.skia.Typeface
import java.io.File
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat

object PenFilePicker : PlatformFilePickerHost {

    private class Req(
        val title: String,
        val exts: Set<String>,
        val allowDirs: Boolean,
        val onResult: (PlatformFileSelection?) -> Unit,
    )

    private class DirReq(val onResult: (ExternalStorageSelection?) -> Unit)

    @Volatile private var req: Req? = null
    @Volatile private var dirReq: DirReq? = null

    private val rootDir: File get() = File(System.getProperty("pen.picker.dir") ?: "/userdisk")
    private var dir: File = File("/userdisk")
    private var entries: List<File> = emptyList()
    private var scroll = 0
    private var dragging = false
    private var downY = 0f
    private var downScroll = 0
    private var w = 0
    private var h = 0

    val isOpen: Boolean get() = req != null || dirReq != null

    // ---- 字体 ----
    private var typeface: Typeface? = null

    private fun face(): Typeface? {
        typeface?.let { return it }
        val bytes = PenMixer.storage?.readAssetBytes("font/DroidSansFallback.ttf")
        val tf = if (bytes != null) {
            runCatching { Data.makeFromBytes(bytes).use { FontMgr.default.makeFromData(it) } }.getOrNull()
        } else null
        typeface = tf ?: runCatching { FontMgr.default.matchFamilyStyle("sans-serif", FontStyle.NORMAL) }.getOrNull()
        return typeface
    }

    private fun font(size: Float): Font? {
        val tf = face() ?: return null
        return Font(tf, size)
    }

    // ---- 入口 ----
    override fun openFilePicker(
        title: String,
        allowedExtensions: Set<String>,
        allowDirectories: Boolean,
        onResult: (PlatformFileSelection?) -> Unit,
    ) {
        dirReq = null
        req = Req(title, allowedExtensions.map { it.lowercase() }.toSet(), allowDirectories, onResult)
        enter(dir)
    }

    override fun requestExternalStorage(onResult: (ExternalStorageSelection?) -> Unit) {
        req = null
        dirReq = DirReq(onResult)
        enter(if (rootDir.isDirectory) rootDir else dir)
    }

    private fun enter(target: File) {
        val d = if (target.isDirectory) target else rootDir
        dir = d
        scroll = 0
        entries = list(d)
    }

    private fun list(d: File): List<File> {
        val all = runCatching { d.listFiles() }.getOrNull() ?: return emptyList()
        val visible = all.filter { !it.name.startsWith(".") }
        val dirs = visible.filter { it.isDirectory }.sortedBy { it.name.lowercase() }
        val files = visible.filter { it.isFile }.sortedBy { it.name.lowercase() }
        return dirs + files
    }

    private fun accept(f: File): Boolean {
        val r = req ?: return true
        if (r.exts.isEmpty()) return true
        return f.name.substringAfterLast('.', "").lowercase() in r.exts
    }

    /** 回调要回到「主线程」（桌面=Compose 线程）——和 Android 的 onActivityResult 一样，
     *  否则会在触摸线程里改 DialogStateStore 的普通字段，跟界面线程抢。 */
    private fun deliver(block: () -> Unit) {
        val ok = runCatching {
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.Main).launch {
                runCatching(block).onFailure { System.err.println("[pencb] " + it) }
            }
            true
        }.getOrDefault(false)
        if (!ok) runCatching(block).onFailure { System.err.println("[pencb] " + it) }
    }

    private fun close(result: PlatformFileSelection?) {
        val r = req
        req = null
        dragging = false
        val cb = r?.onResult ?: return
        deliver { cb(result) }
    }

    private fun closeDir(result: ExternalStorageSelection?) {
        val r = dirReq
        dirReq = null
        dragging = false
        val cb = r?.onResult ?: return
        deliver { cb(result) }
    }

    fun cancel() {
        if (req != null) close(null) else if (dirReq != null) closeDir(null)
    }

    // ---- 布局 ----
    private fun rowCount(hh: Int): Int {
        val s = hh / 266f
        val top = 62 * s
        val bottom = hh - 50 * s
        return maxOf(1, ((bottom - top) / (36 * s)).toInt())
    }

    private fun layoutText(c: Canvas, text: String, x: Float, baseline: Float, size: Float, color: Int, maxWidth: Float) {
        val f = font(size) ?: return
        val p = Paint().apply { this.color = color }
        var t = text
        if (f.measureTextWidth(t) > maxWidth) {
            while (t.length > 1 && f.measureTextWidth(t + "..") > maxWidth) t = t.dropLast(1)
            t += ".."
        }
        c.drawString(t, x, baseline, f, p)
        p.close(); f.close()
    }

    fun render(c: Canvas, width: Int, height: Int) {
        if (!isOpen) return
        w = width; h = height
        val s = height / 266f
        val p = Paint()

        // 背景压暗
        p.color = 0xB0000000.toInt()
        c.drawRect(0f, 0f, width.toFloat(), height.toFloat(), p)

        // 面板
        val pl = 16 * s; val pt = 8 * s; val pr = width - 16 * s; val pb = height - 8 * s
        p.color = 0xF0161A22.toInt()
        c.drawRRect(RRect.makeLTRB(pl, pt, pr, pb, 12 * s), p)
        p.color = 0xFF39465C.toInt(); p.setStroke(true); p.strokeWidth = 1.5f * s
        c.drawRRect(RRect.makeLTRB(pl, pt, pr, pb, 12 * s), p)
        p.setStroke(false)

        val title = req?.title ?: "选择文件夹"
        layoutText(c, title, pl + 14 * s, pt + 30 * s, 21 * s, 0xFFE6EBF5.toInt(), (pr - pl) - 28 * s)
        layoutText(c, dir.absolutePath, pl + 14 * s, pt + 50 * s, 13 * s, 0xFF8A93A6.toInt(), (pr - pl) - 28 * s)

        // 列表
        val listTop = 62 * s
        val rowH = 36 * s
        val rows = rowCount(height)
        val listBottom = listTop + rows * rowH

        val r = req
        val first = if (dir.parentFile != null) listOf<Any>("..") else emptyList()
        val items: List<Any> = first + entries
        scroll = scroll.coerceIn(0, maxOf(0, items.size - rows))

        c.save()
        c.clipRect(org.jetbrains.skia.Rect.makeLTRB(pl, listTop, pr, listBottom))
        for (i in 0 until rows) {
            val idx = scroll + i
            if (idx >= items.size) break
            val y0 = listTop + i * rowH
            val it = items[idx]
            if (it is String) {
                layoutText(c, ".. (上一级)", pl + 16 * s, y0 + 26 * s, 17 * s, 0xFFB8C2D4.toInt(), (pr - pl) - 32 * s)
                continue
            }
            val f = it as File
            val isDir = f.isDirectory
            val ok = isDir || accept(f)
            val col = when {
                isDir -> 0xFF9AD2FF.toInt()
                ok -> 0xFFE6EBF5.toInt()
                else -> 0xFF5A6474.toInt()
            }
            val name = if (isDir) f.name + "/" else f.name
            layoutText(c, name, pl + 16 * s, y0 + 26 * s, 17 * s, col, (pr - pl) - 250 * s)
            if (!isDir) {
                val size = f.length()
                val sizeText = if (size >= 1024 * 1024) "%.1fMB".format(size / 1048576.0) else "%.0fKB".format(size / 1024.0)
                layoutText(c, sizeText, pr - 190 * s, y0 + 26 * s, 13 * s, 0xFF6E7A8C.toInt(), 80 * s)
            }
        }
        c.restore()

        // 滚动条
        if (items.size > rows) {
            val trackH = rows * rowH
            val barH = maxOf(12 * s, trackH * rows / items.size)
            val maxScroll = (items.size - rows).toFloat()
            val barY = listTop + (trackH - barH) * (scroll / maxScroll)
            p.color = 0xFF3A4658.toInt()
            c.drawRect(pr - 6 * s, barY, pr - 3 * s, barY + barH, p)
        }

        // 底部按钮
        val by: Float = height - 42 * s
        val bh = 32 * s
        // 取消
        p.color = 0xFF2A3444.toInt()
        c.drawRRect(RRect.makeLTRB(pl + 12 * s, by, pl + 110 * s, by + bh, 8 * s), p)
        layoutText(c, "取消", pl + 34 * s, by + 22 * s, 17 * s, 0xFFBFC8D8.toInt(), 70 * s)

        // 选择当前文件夹：模组导入允许选目录 / 设置里选存储根目录
        if (dirReq != null || r?.allowDirs == true) {
            val bw2 = 176 * s
            val bx = pr - 12 * s - bw2
            p.color = 0xFF3EA6FF.toInt()
            c.drawRRect(RRect.makeLTRB(bx, by, bx + bw2, by + bh, 8 * s), p)
            layoutText(c, "选择当前文件夹", bx + 18 * s, by + 22 * s, 17 * s, 0xFF0A1622.toInt(), bw2 - 30 * s)
        }
        p.close()
    }

    /** GLES 路径：把选择器直接画进 SHM 裸地址（BGRA raster surface）。 */
    fun renderToAddr(addr: Long, width: Int, height: Int, stride: Int) {
        if (addr == 0L || !isOpen) return
        val info = ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null)
        val surf = Surface.makeRasterDirect(info, addr, stride)
        try { render(surf.canvas, width, height) } finally { surf.close() }
    }

    // ---- 触摸 ----
    fun touch(phase: Int, x: Float, y: Float) {
        if (!isOpen) return
        val s = h / 266f
        val rowH = 36 * s
        val listTop = 62 * s
        val rows = rowCount(h)
        val pr = w - 16 * s
        val pl = 16 * s

        when (phase) {
            0 -> {
                downY = y; downScroll = scroll; dragging = false
            }
            1 -> {
                if (kotlin.math.abs(y - downY) > 12 * s) {
                    dragging = true
                    scroll = (downScroll - ((y - downY) / rowH).toInt()).coerceAtLeast(0)
                }
            }
            else -> {
                if (!dragging) tap(x, y, s, rowH, listTop, rows, pl, pr)
            }
        }
    }

    private fun tap(x: Float, y: Float, s: Float, rowH: Float, listTop: Float, rows: Int, pl: Float, pr: Float) {
        val bh = 32 * s
        val by = h - 42 * s
        // 取消
        if (y >= by && y <= by + bh && x >= pl + 12 * s && x <= pl + 110 * s) { cancel(); return }
        // 选择当前文件夹
        val r = req
        val canPickDir = dirReq != null || r?.allowDirs == true
        if (canPickDir && y >= by && y <= by + bh) {
            val bw2 = 176 * s
            val bx = pr - 12 * s - bw2
            if (x >= bx && x <= bx + bw2) {
                if (dirReq != null) {
                    val uri = "penfs://" + dir.absolutePath
                    closeDir(ExternalStorageSelection(uri, dir.absolutePath))
                } else {
                    close(PlatformFileSelection(dir.absolutePath))
                }
                return
            }
        }
        // 列表行
        val listBottom = listTop + rows * rowH
        if (y < listTop || y >= listBottom) return
        val idx = scroll + ((y - listTop) / rowH).toInt()
        val items: List<Any> =
            (if (dir.parentFile != null) listOf<Any>("..") else emptyList()) + entries
        if (idx !in items.indices) return
        val it = items[idx]
        if (it is String) {
            dir.parentFile?.let { enter(it) }
            return
        }
        val f = it as File
        if (f.isDirectory) { enter(f); return }
        if (accept(f)) close(PlatformFileSelection(f.absolutePath, f.name))
    }
}
