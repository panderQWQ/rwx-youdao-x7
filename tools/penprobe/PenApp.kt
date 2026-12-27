// 笔上「原版界面」：用 desktop 模块的 installApp() 拉起原版 AppSession
// （AppUiController / GameLaunchController / ActionRouter / FrameLoopInstaller 全在），
// Compose 界面用 ImageComposeScene 离屏渲染，游戏画面继续走 SkiaGameSession.renderInto。
package penprobe

import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.ImageComposeScene
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventType
import androidx.compose.ui.input.pointer.PointerType
import androidx.compose.ui.semantics.SemanticsNode
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.unit.Density
import io.github.rwx.app.AppAction
import io.github.rwx.app.AppOptions
import io.github.rwx.app.AppSession
import io.github.rwx.app.FrameScheduler
import io.github.rwx.app.GameFramePresenter
import io.github.rwx.app.installApp
import io.github.rwx.geometry.Viewport
import io.github.rwx.ui.ComposeOverlayContent
import io.github.rwx.ui.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.asCoroutineDispatcher
import java.util.concurrent.Executors

object PenApp {
    @JvmStatic private var session: AppSession? = null
    @JvmStatic private var scene: ImageComposeScene? = null
    @JvmStatic private var w = 0
    @JvmStatic private var h = 0
    @JvmStatic private var tick: (() -> Unit)? = null
    @JvmStatic private var frameNanos = 0L
    @JvmStatic private var composeState: io.github.rwx.ui.AppUiState? = null
    // Compose 的 SnapshotStateObserver 要求 measure/layout/draw 都在同一个线程：
    // 用单线程 dispatcher 给 ImageComposeScene 当 context。
    @JvmStatic private val composeExecutor = Executors.newSingleThreadExecutor { r ->
        Thread(r, "pen-compose").apply { isDaemon = true }
    }
    @JvmStatic private val composeDispatcher = composeExecutor.asCoroutineDispatcher()

    private fun <T> onCompose(block: () -> T): T = composeExecutor.submit(java.util.concurrent.Callable { block() }).get()

    /** 把回调丢回 Compose 线程执行（视同桌面版的 EDT）。 */
    @JvmStatic
    fun postCompose(block: () -> Unit) {
        runCatching { composeExecutor.submit(block) }
    }

    private val scheduler = object : FrameScheduler {
        override fun start(tick: () -> Unit) { PenApp.tick = tick }
        override fun stop() { tick = null }
    }

    @JvmStatic
    fun init(width: Int, height: Int, options: AppOptions) {
        w = width; h = height
        session = installApp(
            viewportProvider = { Viewport(w, h) },
            scheduler = scheduler,
            presenter = GameFramePresenter { },
            options = options,
            // 主菜单「退出」：桌面版是关窗口，笔上必须真的结束 JVM 子进程，
            // 父启动器看到子进程 rc=0 后正常收尾、返回桌面。
            onQuit = {
                Thread {
                    Thread.sleep(200)   // 等 quitApp() 里的存档/清理跑完
                    Runtime.getRuntime().halt(0)
                }.apply { isDaemon = true }.start()
            },
        )
        // 分辨率自适配：比 266 高的屏（X7P 936x280、X8 936x280）按高度等比放大 dp，
        // dp 高度仍归一到 266 → 与 X7 完全同一套布局，只是整屏放大到等比例。
        // 比 266 矮的屏（P5 936x234）保持 1.0 → 走 0.0.5 的「矮屏/密集」紧凑排版，
        // 不会再按 266 的尺寸硬塞进 234 里把内容顶出屏。
        val refH = 266f
        val uiDensity = if (height >= 266) height.toFloat() / refH else 1f
        scene = ImageComposeScene(width, height, Density(uiDensity), composeDispatcher) {
            AppContent()
        }
    }

    @Composable
    private fun AppContent() {
        val s = session ?: return
        val state by s.uiState.collectAsState()
        composeState = state
        ComposeOverlayContent(
            state = state,
            onMenuAction = { s.dispatch(AppAction.Menu(it)) },
            onSettingsAction = { s.dispatch(AppAction.Settings(it)) },
            onBack = { s.dispatch(AppAction.Back) },
            onLevelSelectAction = { r, a -> s.dispatch(AppAction.LevelSelect(r, a)) },
            onPauseAction = { s.dispatch(AppAction.Pause(it)) },
            onMultiplayerAction = { k, r, a -> s.dispatch(AppAction.Multiplayer(k, r, a)) },
            onBattleRoomAction = { r, a -> s.dispatch(AppAction.BattleRoom(r, a)) },
            onDialogAction = { r, a -> s.dispatch(AppAction.Dialog(r, a)) },
            onLoadingCancel = { s.dispatch(AppAction.LoadingCancel(it)) },
            onModsAction = { r, a -> s.dispatch(AppAction.Mods(r, a)) },
            onResourceBrowserAction = { r, a -> s.dispatch(AppAction.ResourceBrowser(r, a)) },
            onReplaySelectAction = { r, a -> s.dispatch(AppAction.ReplaySelect(r, a)) },
            onModWindowAction = { r, a -> s.dispatch(AppAction.ModWindow(r, a)) },
            onGameInput = { s.dispatch(AppAction.GameInput(it)) },
        )
    }

    @JvmStatic
    fun state(): io.github.rwx.ui.AppUiState? = session?.uiState?.value

    @JvmStatic
    fun hasTick(): Boolean = tick != null

    @JvmStatic
    fun enableCompose(enabled: Boolean) {
        session?.setComposeUiEnabled(enabled)
    }

    /** 每帧：先驱动原版帧驱动（screenPresenter / updateFrame / setGameVisible 等），再渲染 Compose。 */
    @JvmStatic
    fun tickFrame(nanos: Long) {
        frameNanos = nanos
        tick?.invoke()
        tickIme()
    }

    /* ---- 系统输入法桥（RWX）：笔上没有软键盘，Compose 的 OutlinedTextField 点了也打不出字。
       对话框里出现 textInput 就写 /tmp/pen_ime_req，宿主用 of_game_request_ime 调起
       OpenFalcon 系统输入法；结果写回 /tmp/pen_ime_res，这里读出来 EditInput 填回草稿。 ---- */
    @JvmStatic private var imeDialogRevision = -1L

    /** 页面上的文本框（关卡搜索/聊天/设置等）不经过 DialogUiState，用语义树找"有焦点的可编辑节点"。 */
    @JvmStatic private var imeFieldKey: String? = null
    @JvmStatic private var imeFieldPending = false
    @JvmStatic private var imeFieldPendingAt = 0L

    @JvmStatic
    fun tickIme() {
        val st = composeState ?: return
        val d = st.dialog
        if (d == null) { imeDialogRevision = -1L; tickImeForFocusedField(); return }
        val ti = d.textInput ?: return
        if (imeDialogRevision != d.revision) {
            imeDialogRevision = d.revision
            runCatching {
                java.io.File("/tmp/pen_ime_req").writeText(
                    "128\n" + ti.value.replace("\n", " ") + "\n" + ti.hint.replace("\n", " "))
            }
            runCatching { java.io.File("/tmp/pen_ime_res").delete() }
            return
        }
        val f = java.io.File("/tmp/pen_ime_res")
        if (!f.exists()) return
        val body = runCatching { f.readText() }.getOrDefault("")
        runCatching { f.delete() }
        val nl = body.indexOf('\n')
        val ok = body.substring(0, if (nl < 0) body.length else nl).trim() == "1"
        val text = if (nl < 0) "" else body.substring(nl + 1).trimEnd('\n')
        if (ok && session != null) {
            postCompose {
                session?.dispatch(AppAction.Dialog(d.revision, DialogUiAction.EditInput(text, ti.valueRevision)))
            }
        }
    }

    private fun collectFocusedEditable(node: SemanticsNode,
                                       out: MutableList<SemanticsNode>) {
        val c = node.config
        runCatching {
            val editable = c.getOrNull(SemanticsProperties.EditableText)
            val focused = c.getOrNull(SemanticsProperties.Focused)
            if (editable != null && focused == true) out.add(node)
        }
        node.children.forEach { collectFocusedEditable(it, out) }
    }

    /**
     * 全页面的系统输入法桥：Compose 文本字段获得焦点后，读语义树拿到当前文本 + SetText 动作，
     * 写 /tmp/pen_ime_req 调起 OpenFalcon 输入法，结果回来用 SetText 回填。
     * 这样关卡搜索框、战斗室聊天、设置里的输入框也能打字，而不只是对话框。
     */
    private var imeScanFrame = 0

    private fun tickImeForFocusedField() {
        val sc = scene ?: return
        if (++imeScanFrame % 12 != 0) return
        val resultFile = java.io.File("/tmp/pen_ime_res")
        if (imeFieldPending && resultFile.exists()) {
            val body = runCatching { resultFile.readText() }.getOrDefault("")
            runCatching { resultFile.delete() }
            val nl = body.indexOf('\n')
            val ok = body.substring(0, if (nl < 0) body.length else nl).trim() == "1"
            val text = if (nl < 0) "" else body.substring(nl + 1).trimEnd('\n')
            imeFieldPending = false
            if (ok) {
                val node = onCompose { findFocusedEditable(sc) }
                val action = node?.let { runCatching {
                    it.config.getOrNull(androidx.compose.ui.semantics.SemanticsActions.SetText)?.action
                }.getOrNull() }
                if (action != null) {
                    postCompose { runCatching { action(androidx.compose.ui.text.AnnotatedString(text)) } }
                }
            }
            return
        }
        if (imeFieldPending) {
            // 输入法被关掉但没回结果（或没拿到 EditText 焦点）时，超时后允许再请求一次
            if (System.currentTimeMillis() - imeFieldPendingAt > 45000) { imeFieldPending = false; imeFieldKey = null } else return
        }
        val nodes = onCompose {
            val list = ArrayList<SemanticsNode>()
            sc.semanticsOwners.forEach { owner ->
                owner.rootSemanticsNode?.let { collectFocusedEditable(it, list) }
            }
            list
        }
        val node = nodes.firstOrNull() ?: run { imeFieldKey = null; return }
        val key = node.id.toString() + ":" + (node.config.getOrNull(SemanticsProperties.EditableText)?.text ?: "")
        if (key == imeFieldKey) return
        imeFieldKey = key
        val current = node.config.getOrNull(SemanticsProperties.EditableText)?.text ?: ""
        val hint = node.config.getOrNull(SemanticsProperties.Text)?.joinToString(" ") { it.text }
            ?: node.config.getOrNull(SemanticsProperties.ContentDescription)?.joinToString(" ")
            ?: ""
        runCatching {
            java.io.File("/tmp/pen_ime_req").writeText(
                "128\n" + current.replace("\n", " ") + "\n" + hint.replace("\n", " "))
        }
        runCatching { resultFile.delete() }
        imeFieldPending = true
        imeFieldPendingAt = System.currentTimeMillis()
    }

    private fun findFocusedEditable(sc: ImageComposeScene): SemanticsNode? {
        val list = ArrayList<SemanticsNode>()
        sc.semanticsOwners.forEach { owner ->
            owner.rootSemanticsNode?.let { collectFocusedEditable(it, list) }
        }
        return list.firstOrNull()
    }

    /** 是否应该把触摸交给 Compose 界面（界面可见时）。 */
    @JvmStatic
    fun overlayVisible(): Boolean = session?.uiState?.value?.showComposeOverlay == true

    @JvmStatic
    fun touch(phase: Int, x: Float, y: Float) {
        val sc = scene ?: return
        // 重新点一下（同一个）文本框也要能再次调起输入法：按下就把去重 key 清掉
        if (phase == 0 && !imeFieldPending) imeFieldKey = null
        val type = when (phase) {
            0 -> PointerEventType.Press
            1 -> PointerEventType.Move
            2 -> PointerEventType.Release
            else -> PointerEventType.Release
        }
        // 必须把指针类型标成 Touch：默认是 Mouse，horizontalScroll 只认触摸/滚轮，
        // 鼠标拖拽滑动列表不会动（实测：Touch → scroll 263，Mouse → 0）。
        onCompose { sc.sendPointerEvent(type, Offset(x, y), type = PointerType.Touch) }
    }

    /** 把 Compose 渲染出的图像画到游戏帧缓冲的 Canvas 上（叠在游戏画面之上）。 */
    @JvmStatic
    var debugOverlayPath: String? = null

    @JvmStatic
    fun renderOverlay(canvas: org.jetbrains.skia.Canvas) {
        val sc = scene ?: return
        // ImageComposeScene 的 measure/layout/draw 必须在同一个线程（它就是自己那个 compose 线程）
        val image = onCompose { sc.render(frameNanos) }
        try {
            canvas.drawImage(image, 0f, 0f)
            val p = debugOverlayPath
            if (p != null) {
                val data = image.encodeToData(org.jetbrains.skia.EncodedImageFormat.PNG)
                if (data != null) java.io.File(p).writeBytes(data.bytes)
                debugOverlayPath = null
            }
        } finally {
            image.close()
        }
    }


    /** GLES 路径：把 Compose 覆盖层直接画到 SHM 裸地址（BGRA raster surface）。 */
    @JvmStatic
    fun renderOverlayToAddr(addr: Long, w: Int, h: Int, stride: Int) {
        if (addr == 0L) return
        val info = org.jetbrains.skia.ImageInfo(w, h,
            org.jetbrains.skia.ColorType.BGRA_8888,
            org.jetbrains.skia.ColorAlphaType.PREMUL, null)
        val surf = org.jetbrains.skia.Surface.makeRasterDirect(info, addr, stride)
        renderOverlay(surf.canvas)
        surf.close()
    }

    @JvmStatic
    fun close() {
        scene?.close(); scene = null
        session?.close(); session = null
    }
}
