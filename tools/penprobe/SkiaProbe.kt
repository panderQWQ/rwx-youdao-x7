// 笔上 Skia 离屏渲染探针：用 desktop 模块的 SkiaGameSession 跑原版游戏逻辑，
// 把每帧画进 OpenFalcon 的 SHM 帧缓冲（makeRasterDirect）。界面层见 PenApp。
package penprobe

import io.github.rwx.DesktopFontMetrics
import io.github.rwx.PlatformBridge
import io.github.rwx.DesktopPlatformBridge
import io.github.rwx.PlatformStorage
import io.github.rwx.di.coreModule
import io.github.rwx.di.desktopModule
import io.github.rwx.i18n.LocaleSettings
import io.github.rwx.render.canvas.GameFontMetrics
import io.github.rwx.skia.SkiaGameSession
import org.jetbrains.skia.Bitmap
import org.jetbrains.skia.ColorAlphaType
import org.jetbrains.skia.ColorType
import org.jetbrains.skia.ImageInfo
import org.jetbrains.skia.DirectContext
import org.jetbrains.skia.Pixmap
import org.jetbrains.skia.Surface
import org.koin.core.component.KoinComponent
import org.koin.core.component.get
import org.koin.core.context.GlobalContext
import org.koin.dsl.module

object Probe : KoinComponent {
    @JvmStatic private var session: SkiaGameSession? = null
    @JvmStatic private var surface: Surface? = null
    @JvmStatic private var bitmap: Bitmap? = null
    @JvmStatic private var directAddr: Long = 0L
    @JvmStatic private var directInfo: ImageInfo? = null
    @JvmStatic private var gpuSurface: Surface? = null
    @JvmStatic private var shmPixmap: Pixmap? = null
    @JvmStatic private var tRender = 0L
    @JvmStatic private var tRead = 0L
    @JvmStatic private var tCount = 0
    @JvmStatic private var rGame = 0L
    @JvmStatic private var rOverlay = 0L
    @JvmStatic private var rCount = 0
    private val timing = System.getProperty("rwx.timing") == "1"
    @JvmStatic private var gpuCtx: DirectContext? = null
    @JvmStatic private var w = 0
    @JvmStatic private var h = 0
    @JvmStatic private var frameNo = 0L
    @JvmStatic private var sumNs = 0L
    @JvmStatic private var framesSinceLog = 0

    @JvmStatic
    fun init(width: Int, height: Int) {
        w = width; h = height
        val options = io.github.rwx.app.AppOptions(isDesktop = true, backendId = "skia", autoUpdateCheck = false, showDemoDialog = System.getProperty("rwx.demoDialog") == "1")
        GlobalContext.startKoin {
            modules(coreModule, desktopModule, module {
                single { options }
                // 笔上没有 OpenAL：PlatformBridge 用 headless 版，但音频换成我们自己用
                // Java Sound（SourceDataLine）+ jorbis 解 OGG 的实现，否则全程静音。
                single<PlatformBridge> { PenPlatformBridge(DesktopPlatformBridge(headless = true)) }
            })
        }
        val storage = get<PlatformStorage>()
        // 笔上没有系统文件选择器（PlatformFilePickerHost 为 null → 模组导入点了没反应）
        runCatching { get<PlatformBridge>().filePickerHost = PenFilePicker }
        // 设置里选的外部存储目录要能真正读写（原版靠 SAF，笔上没有）
        runCatching { io.github.rwx.SafPlatformBridge.install(PenSafAccess) }
        PenMixer.init(storage)   // 音乐/音效混音器先拿到素材入口
        storage.createDirectories()
        GameFontMetrics.install(DesktopFontMetrics(storage))
        LocaleSettings.initialize()
        // 笔上没有 OpenAL：用 NullMusicFactory，避免 DesktopPlatform 的 OpenAL 依赖
        // 笔上没有 OpenAL：音乐也用我们自己的 PenMusicFactory（jorbis 解码 → PenMixer）
        com.corrodinggames.rts.gameFramework.MusicManager.musicFactory = PenMusicFactory(storage)
        session = get<SkiaGameSession>()
        // 帧缓冲由 jvmhost 每帧传进来（raw address），这里先建一个自有 raster surface 兜底
        surface = Surface.makeRasterN32Premul(width, height)
        bitmap = Bitmap()
        bitmap!!.allocN32Pixels(width, height, false)
        // GPU 路径：jvmhost 用 of_game_init_gl_headless 起了 ES2 上下文（Mali-G52）后设 RWX_GPU=1
        if (System.getenv("RWX_GPU") == "1") {
            try {
                val dc = DirectContext.makeGL()
                val info = ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null)
                gpuSurface = Surface.makeRenderTarget(dc, false, info)
                gpuCtx = dc
                // 纹理也走 GPU：所有 SkiaTexture 的 surface 变成 render target（在 SkiaTexture 创建时读它）
                io.github.rwx.render.SkiaGpu.context = dc
                System.err.println("[probe] GPU surface ready: " + gpuSurface)
            } catch (t: Throwable) {
                System.err.println("[probe] GPU init failed: " + t)
                t.printStackTrace()
                gpuSurface = null
            }
        }
        // 原版 AppSession：菜单/关卡/设置在 PenApp 里用 ImageComposeScene 渲染
        PenApp.init(width, height, options)
        PenApp.enableCompose(true)
    }

    @JvmStatic
    fun touch(phase: Int, slot: Int, x: Float, y: Float) {
        if (PenFilePicker.isOpen) { PenFilePicker.touch(phase, x, y); return }
        if (PenApp.overlayVisible()) {
            // 界面在：触摸交给 Compose（它会把未消费的转给游戏）
            PenTouch.reset()
            PenApp.touch(phase, x, y)
            return
        }
        val s = session ?: return
        // 多点触控：整组快照（锚点永远 = 第一个按下的手指），而不是单 pointer 覆盖 index 0
        PenTouch.handle(phase, slot, x, y) {
            when (phase) {
                0 -> s.submitPointer(x, y, true, slot)
                1 -> s.movePointer(x, y)
                2, 3 -> s.submitPointer(x, y, false, slot)
            }
        }
    }

    @JvmStatic
    fun key(down: Int, code: Int) {}

    /** jvmhost 直接传 SHM 帧缓冲的裸地址（Java 19+ 不能靠反射读 Buffer.address 了）。 */
    @JvmStatic
    fun render(addr: Long, width: Int, height: Int, stride: Int, dt: Float) {
        val s = session ?: return
        val start = System.nanoTime()
        // 1) 驱动原版帧循环（frameDriver：屏幕状态、updateFrame、setGameVisible…）
        PenApp.tickFrame(System.nanoTime())
        // 2) 零拷贝：把 SHM 帧缓冲地址直接当 Skia raster surface 的像素内存
        if (addr != 0L) {
            if (addr != directAddr) {
                directAddr = addr
                directInfo = ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null)
                surface?.close()
                surface = Surface.makeRasterDirect(directInfo!!, addr, stride)
            }
            val surf = surface ?: return
            val gs = gpuSurface
            if (gs != null) {
                // 渲染进 GPU surface，再用 GPU 的 readPixels 直接落进 SHM 内存（Pixmap 包住裸地址）。
                val r0 = System.nanoTime()
                if (s.isGameVisible()) s.renderInto(gs.canvas, width, height, dt)
                if (PenApp.overlayVisible()) PenApp.renderOverlay(gs.canvas)
                if (PenFilePicker.isOpen) PenFilePicker.render(gs.canvas, width, height)
                val r1 = System.nanoTime()
                var pm = shmPixmap
                if (pm == null) {
                    pm = Pixmap()
                    pm.reset(ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null), addr, stride, null)
                    shmPixmap = pm
                }
                gs.readPixels(pm, 0, 0)
                gpuCtx?.flushAndSubmit(gs, false)
                val r2 = System.nanoTime()
                tRender += r1 - r0; tRead += r2 - r1
                if (++tCount % 120 == 0) {
                    if (timing) System.err.println("[probe] gpu render=" + tRender / 120 / 1000000 + "ms readback=" + tRead / 120 / 1000000 + "ms")
                    tRender = 0; tRead = 0
                }
            } else {
                val q0 = System.nanoTime()
                if (s.isGameVisible()) s.renderInto(surf.canvas, width, height, dt)
                val q1 = System.nanoTime()
                if (PenApp.overlayVisible()) PenApp.renderOverlay(surf.canvas)
                if (PenFilePicker.isOpen) PenFilePicker.render(surf.canvas, width, height)
                val q2 = System.nanoTime()
                rGame += q1 - q0; rOverlay += q2 - q1
                if (++rCount % 120 == 0) {
                    if (timing) System.err.println("[probe] raster game=" + rGame / 120 / 1000000 + "ms overlay=" + rOverlay / 120 / 1000000 + "ms")
                    rGame = 0; rOverlay = 0
                }
            }
        } else {
            val surf = surface ?: return
            val gs = gpuSurface
            if (gs != null) {
                // 渲染进 GPU surface，再用 GPU 的 readPixels 直接落进 SHM 内存（Pixmap 包住裸地址）。
                val r0 = System.nanoTime()
                if (s.isGameVisible()) s.renderInto(gs.canvas, width, height, dt)
                if (PenApp.overlayVisible()) PenApp.renderOverlay(gs.canvas)
                if (PenFilePicker.isOpen) PenFilePicker.render(gs.canvas, width, height)
                val r1 = System.nanoTime()
                var pm = shmPixmap
                if (pm == null) {
                    pm = Pixmap()
                    pm.reset(ImageInfo(width, height, ColorType.BGRA_8888, ColorAlphaType.PREMUL, null), addr, stride, null)
                    shmPixmap = pm
                }
                gs.readPixels(pm, 0, 0)
                gpuCtx?.flushAndSubmit(gs, false)
                val r2 = System.nanoTime()
                tRender += r1 - r0; tRead += r2 - r1
                if (++tCount % 120 == 0) {
                    if (timing) System.err.println("[probe] gpu render=" + tRender / 120 / 1000000 + "ms readback=" + tRead / 120 / 1000000 + "ms")
                    tRender = 0; tRead = 0
                }
            } else {
                if (s.isGameVisible()) s.renderInto(surf.canvas, width, height, dt)
                if (PenApp.overlayVisible()) PenApp.renderOverlay(surf.canvas)
                if (PenFilePicker.isOpen) PenFilePicker.render(surf.canvas, width, height)
            }
            surf.readPixels(bitmap!!, 0, 0)
        }
        sumNs += System.nanoTime() - start
        framesSinceLog++
    }
}
