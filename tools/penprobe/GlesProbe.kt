package penprobe

import io.github.rwx.DesktopPlatformBridge
import io.github.rwx.PlatformBridge
import io.github.rwx.PlatformStorage
import io.github.rwx.di.coreModule
import io.github.rwx.di.desktopModule
import io.github.rwx.i18n.LocaleSettings
import io.github.rwx.render.canvas.GameFontMetrics
import io.github.rwx.DesktopFontMetrics
import io.github.rwx.app.AppOptions
import io.github.rwx.skia.SkiaGameSession
import io.github.rwx.gles.GlesGameSession
import org.koin.core.component.KoinComponent
import org.koin.core.component.get
import org.koin.core.context.GlobalContext
import org.koin.dsl.module
import android.opengl.GLES20

/**
 * 纯 GLES 渲染入口：复用原版 SkiaGameSession 的全部游戏逻辑（帧驱动/输入/地图），
 * 只把渲染后端换成 GLES。GLES 画进 FBO → readPixels 进 SHM → jvmhost present。
 */
object GlesProbe : KoinComponent {
    @JvmStatic private var session: SkiaGameSession? = null
    @JvmStatic private var gles: GlesGameSession? = null
    @JvmStatic private var w = 0
    @JvmStatic private var h = 0
    @JvmStatic private var fbo = 0
    @JvmStatic private var fboTex = 0
    @JvmStatic private var fpsFrames = 0
    @JvmStatic private var fpsStart = 0L

    @JvmStatic
    fun init(width: Int, height: Int) {
        w = width; h = height
        val options = AppOptions(isDesktop = true, backendId = "skia", autoUpdateCheck = false, showDemoDialog = System.getProperty("rwx.demoDialog") == "1")
        GlobalContext.startKoin {
            modules(coreModule, desktopModule, module {
                single { options }
                single<PlatformBridge> { PenPlatformBridge(DesktopPlatformBridge(headless = true)) }
                // 覆盖 desktopModule 的绑定：让 installApp 和 Probe 共用同一个注入 GLES 的 session
                single<io.github.rwx.gles.GlesGameSession> { io.github.rwx.gles.GlesGameSession(get()) }
                single<SkiaGameSession> {
                    SkiaGameSession(get(), injectedGraphics = get<io.github.rwx.gles.GlesGameSession>().engine)
                }
                single<io.github.rwx.session.GameSession> { get<SkiaGameSession>() }
            })
        }
        val storage = get<PlatformStorage>()
        runCatching { get<PlatformBridge>().filePickerHost = PenFilePicker }
        // 设置里选的外部存储目录要能真正读写（原版靠 SAF，笔上没有）
        runCatching { io.github.rwx.SafPlatformBridge.install(PenSafAccess) }
        PenMixer.init(storage)   // 音乐/音效混音器先拿到素材入口
        storage.createDirectories()
        GameFontMetrics.install(DesktopFontMetrics(storage))
        LocaleSettings.initialize()
        // 笔上没有 OpenAL：音乐也用我们自己的 PenMusicFactory（jorbis 解码 → PenMixer）
        com.corrodinggames.rts.gameFramework.MusicManager.musicFactory = PenMusicFactory(storage)

        gles = get<io.github.rwx.gles.GlesGameSession>()
        session = get<SkiaGameSession>()

        // FBO
        val fb = IntArray(1); GLES20.glGenFramebuffers(1, fb, 0); fbo = fb[0]
        val tx = IntArray(1); GLES20.glGenTextures(1, tx, 0); fboTex = tx[0]
        GLES20.glBindTexture(GLES20.GL_TEXTURE_2D, fboTex)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MIN_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexParameteri(GLES20.GL_TEXTURE_2D, GLES20.GL_TEXTURE_MAG_FILTER, GLES20.GL_LINEAR)
        GLES20.glTexImage2D(GLES20.GL_TEXTURE_2D, 0, GLES20.GL_RGBA, w, h, 0,
            GLES20.GL_RGBA, GLES20.GL_UNSIGNED_BYTE, null)
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        GLES20.glFramebufferTexture2D(GLES20.GL_FRAMEBUFFER, GLES20.GL_COLOR_ATTACHMENT0,
            GLES20.GL_TEXTURE_2D, fboTex, 0)
        val st = GLES20.glCheckFramebufferStatus(GLES20.GL_FRAMEBUFFER)
        System.err.println("[glesprobe] FBO status=" + Integer.toHexString(st))
        if (st != GLES20.GL_FRAMEBUFFER_COMPLETE) System.err.println("[glesprobe] FBO INCOMPLETE!")

        // 原版 Compose UI
        PenApp.init(width, height, options)
        PenApp.enableCompose(true)
        fpsStart = System.nanoTime()
    }

    @JvmStatic
    fun touch(phase: Int, slot: Int, x: Float, y: Float) {
        if (PenFilePicker.isOpen) { PenFilePicker.touch(phase, x, y); return }
        if (PenApp.overlayVisible()) { PenTouch.reset(); PenApp.touch(phase, x, y); return }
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

    @JvmStatic fun key(down: Int, code: Int) {}

    @JvmStatic
    fun render(addr: Long, width: Int, height: Int, stride: Int, dt: Float) {
        val s = session ?: return
        PenApp.tickFrame(System.nanoTime())
        // 1) GLES 画进 FBO
        GLES20.glBindFramebuffer(GLES20.GL_FRAMEBUFFER, fbo)
        gles!!.gameVisible = s.isGameVisible()
        s.renderGles(width, height, dt)
        // 2) readPixels 到 SHM（GLES 读回是 RGBA，SHM 是 BGRA，需要交换 R/B）
        if (addr != 0L) {
            // nativeReadPixels 内部已做 RGBA→BGRA 交换
            GLES20.nativeReadPixels(addr, width, height)
        }
        // 3) Compose UI 覆盖：PenApp 用 Skia 画到临时 raster，再叠到 SHM
        if (PenApp.overlayVisible()) {
            PenApp.renderOverlayToAddr(addr, width, height, stride)
        }
        if (PenFilePicker.isOpen) PenFilePicker.renderToAddr(addr, width, height, stride)
        fpsFrames++
        if (fpsFrames % 120 == 0) {
            val now = System.nanoTime()
            val sec = (now - fpsStart) / 1e9
            System.err.println("[glesprobe] fps=" + (120.0/sec).toFloat())
            fpsStart = now
        }
    }

}
