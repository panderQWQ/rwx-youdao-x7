package penprobe

import com.corrodinggames.rts.gameFramework.GameEngine
import io.github.rwx.input.MultiTouchPointerState

/**
 * 多点触控整组快照（等价于 Android 的 MotionEvent → processTouchSnapshot）。
 *
 * 以前每个触点都走 submitPointer（单 pointer，永远写 index 0），所以
 * 「按住第 1 根手指当锚点、第 2 根手指拖选择框」时 index 0 被第 2 根手指顶掉，
 * 框跟着它跑（(2,2)~(3,3)），换手又跳。
 * 改成快照后：index 0 = 第一个按下的手指，index 1 = 第二个……
 * 与原版 Android 的数组顺序一致，视觉上就是原版的「双指框」。
 */
object PenTouch {
    /** 按下顺序：[0] 是最先按下的手指 */
    private val order = ArrayList<Int>()
    private val pos = HashMap<Int, FloatArray>()
    private val px = FloatArray(10)
    private val py = FloatArray(10)

    /** 覆盖层抢走触摸或回到桌面时，清掉残留触点。 */
    fun reset() {
        if (order.isEmpty()) return
        order.clear(); pos.clear()
        state()?.processTouchSnapshot(px, py, 0, false, 0)
    }

    private fun state(): MultiTouchPointerState? = try {
        GameEngine.getInstance()?.activeGameView?.settings
    } catch (t: Throwable) { null }

    fun handle(phase: Int, slot: Int, x: Float, y: Float, fallback: () -> Unit) {
        val st = state()
        if (st == null) { fallback(); return }   // 还没进游戏（菜单等）

        when (phase) {
            0, 1 -> {                            // DOWN / MOVE
                if (!order.contains(slot)) order.add(slot)
                pos[slot] = floatArrayOf(x, y)
                if (order.size > 10) { order.removeAt(order.size - 1) }
                emit(st, true)
            }
            2, 3 -> {                            // UP / CANCEL
                order.remove(slot); pos.remove(slot)
                emit(st, order.isNotEmpty())
            }
        }
    }

    private fun emit(st: MultiTouchPointerState, down: Boolean) {
        val n = minOf(order.size, 10)
        for (i in 0 until n) {
            val p = pos[order[i]]
            px[i] = p?.get(0) ?: 0f
            py[i] = p?.get(1) ?: 0f
        }
        st.processTouchSnapshot(px, py, n, down && n > 0, 0)
    }
}
