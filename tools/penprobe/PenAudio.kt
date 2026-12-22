package penprobe

import io.github.rwx.PlatformAudio
import io.github.rwx.PlatformBridge
import io.github.rwx.PlatformStorage
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.atomic.AtomicBoolean
import javax.sound.sampled.AudioFormat
import javax.sound.sampled.AudioSystem
import javax.sound.sampled.DataLine
import javax.sound.sampled.SourceDataLine

/** 笔上音频后端：Java Sound 的 SourceDataLine + jorbis 解 OGG。
 *  desktop 模块在笔上走的是 headless PlatformAudio（空实现），所以原本全程静音。 */
class PenPlatformBridge(private val d: PlatformBridge) : PlatformBridge by d {
    override val audio: PlatformAudio = PenPlatformAudio(d.storage, d)
}

class PenSink(private val probe: () -> Unit) {
    fun refill() = probe()
}

object PenMixer {
    const val RATE = 44100
    const val CHUNK = 440               // 每轮 10ms

    @Volatile var storage: PlatformStorage? = null
    private var line: SourceDataLine? = null
    private var started = false
    private val voices = ArrayList<PenVoice>()
    private val streams = ArrayList<PenStream>()

    fun init(s: PlatformStorage) { storage = s }

    @Synchronized
    private fun ensure(): Boolean {
        if (started) return line != null
        started = true
        try {
            val fmt = AudioFormat(RATE.toFloat(), 16, 2, true, false)
            val info = DataLine.Info(SourceDataLine::class.java, fmt)
            val l = AudioSystem.getLine(info) as SourceDataLine
            l.open(fmt, RATE * 4)
            l.start()
            line = l
            System.err.println("[penaudio] mixer ready: ${l.format}")
            Thread { mixLoop() }.apply { isDaemon = true; start() }
        } catch (t: Throwable) {
            System.err.println("[penaudio] mixer init failed: $t")
            line = null
        }
        return line != null
    }

    fun play(pcm: ShortArray, vol: Float) {
        if (!ensure()) return
        synchronized(voices) {
            if (voices.size > 20) voices.removeAt(0)
            voices.add(PenVoice(pcm, vol))
        }
    }

    fun addStream(s: PenStream) {
        if (!ensure()) return
        synchronized(streams) { streams.add(s) }
    }
    fun removeStream(s: PenStream) { synchronized(streams) { streams.remove(s) } }

    private fun mixLoop() {
        val data = ShortArray(CHUNK * 2)
        val bytes = ByteArray(CHUNK * 4)
        while (true) {
            java.util.Arrays.fill(data, 0)
            synchronized(voices) {
                val it = voices.iterator()
                while (it.hasNext()) {
                    val v = it.next()
                    for (i in 0 until CHUNK) {
                        if (v.pos >= v.pcm.size) { it.remove(); break }
                        val s = v.pcm[v.pos++].toInt()
                        data[i * 2] = clamp(data[i * 2] + s).toShort()
                        data[i * 2 + 1] = clamp(data[i * 2 + 1] + s).toShort()
                    }
                }
            }
            synchronized(streams) {
                val it = streams.iterator()
                while (it.hasNext()) {
                    val st = it.next()
                    if (st.paused || st.vol <= 0.001f) continue
                    var left = CHUNK
                    var off = 0
                    while (left > 0) {
                        val blk = st.cur ?: st.poll()
                        if (blk == null) break
                        st.cur = blk
                        val n = minOf(left, (blk.size - st.curPos) / 2)
                        if (n <= 0) { st.cur = null; st.curPos = 0; continue }
                        for (i in 0 until n) {
                            val a = (blk[st.curPos + i * 2].toInt() * st.vol).toInt()
                            val b = (blk[st.curPos + i * 2 + 1].toInt() * st.vol).toInt()
                            data[(off + i) * 2] = clamp(data[(off + i) * 2] + a).toShort()
                            data[(off + i) * 2 + 1] = clamp(data[(off + i) * 2 + 1] + b).toShort()
                        }
                        st.curPos += n * 2
                        off += n; left -= n
                        if (st.curPos >= blk.size) { st.cur = null; st.curPos = 0 }
                    }
                }
            }
            for (i in data.indices) {
                bytes[i * 2] = (data[i].toInt() and 0xff).toByte()
                bytes[i * 2 + 1] = ((data[i].toInt() shr 8) and 0xff).toByte()
            }
            try { line?.write(bytes, 0, bytes.size) } catch (t: Throwable) { try { Thread.sleep(5) } catch (_: Throwable) {} }
        }
    }

    private fun clamp(v: Int): Int = if (v > 32767) 32767 else if (v < -32768) -32768 else v
}

class PenVoice(val pcm: ShortArray, val vol: Float) { var pos = 0 }

class PenPlatformAudio(private val storage: PlatformStorage, private val bridge: PlatformBridge) : PlatformAudio {
    private val raw = ConcurrentHashMap<String, ByteArray>()
    private val decoded = ConcurrentHashMap<String, ShortArray>()

    init { PenMixer.init(storage) }

    override fun registerSound(id: String, file: java.io.File) { runCatching { raw[id] = file.readBytes() } }

    override fun registerSound(id: String, data: ByteArray, fileName: String) { raw[id] = data }

    override fun registerBuiltInSound(id: String, name: String): Boolean {
        for (ext in listOf("ogg", "wav")) {
            val b = storage.readAssetBytes("sounds/$name.$ext") ?: continue
            raw[id] = b
            return true
        }
        return false
    }

    override fun unregisterSound(id: String) { raw.remove(id); decoded.remove(id) }

    override fun playSound(id: String, volume: Float, pan: Float, pitch: Float) {
        if (volume <= 0.001f) return
        val pcm = decoded[id] ?: run {
            val d = raw[id] ?: return
            val p = runCatching { decodeAudio(d) }.getOrNull()
            if (p == null || p.isEmpty()) {
                System.err.println("[penaudio] decode failed or empty: $id bytes=${d.size}")
                return
            }
            decoded[id] = p
            p
        }
        PenMixer.play(pcm, volume.coerceIn(0f, 1f))
    }
}

/** 解码成 44100Hz / 16bit / 双声道 PCM。支持 OGG Vorbis 和 16bit PCM WAV。 */
fun decodeAudio(data: ByteArray): ShortArray {
    val isWav = data.size > 12 && data[0] == 'R'.code.toByte() && data[1] == 'I'.code.toByte()
    var rate = 44100
    var channels = 1
    val pcmBytes: ByteArray
    if (isWav) {
        val ais = AudioSystem.getAudioInputStream(ByteArrayInputStream(data))
        val fmt = ais.format
        rate = fmt.sampleRate.toInt().coerceAtLeast(8000)
        channels = fmt.channels.coerceAtLeast(1)
        pcmBytes = if (fmt.sampleSizeInBits == 16 && !fmt.isBigEndian) ais.readAll()
        else {
            val f16 = AudioFormat(rate.toFloat(), 16, channels, true, false)
            AudioSystem.getAudioInputStream(f16, ais).readAll()
        }
    } else {
        val ogg = com.corrodinggames.rts.java.audio.lwjgl.OggInputStream(ByteArrayInputStream(data))
        rate = ogg.sampleRate.coerceAtLeast(8000)
        channels = ogg.channels.coerceAtLeast(1)
        pcmBytes = ogg.readAll()
        runCatching { ogg.close() }
    }
    return resample(pcmBytes, rate, channels)
}

private fun resample(pcm: ByteArray, rate: Int, channels: Int): ShortArray {
    val srcFrames = pcm.size / (2 * channels)
    if (srcFrames == 0) return ShortArray(0)
    val outFrames = (srcFrames.toLong() * 44100 / rate).toInt()
    val out = ShortArray(outFrames * 2)
    for (i in 0 until outFrames) {
        val si = (i.toLong() * rate / 44100).toInt().coerceAtMost(srcFrames - 1)
        val base = si * channels * 2
        val l = ((pcm[base].toInt() and 0xff) or (pcm[base + 1].toInt() shl 8)).toShort()
        val r = if (channels > 1) ((pcm[base + 2].toInt() and 0xff) or (pcm[base + 3].toInt() shl 8)).toShort() else l
        out[i * 2] = l
        out[i * 2 + 1] = r
    }
    return out
}

fun InputStream.readAll(): ByteArray {
    val b = ByteArrayOutputStream(); val t = ByteArray(8192)
    while (true) { val n = read(t); if (n <= 0) break; b.write(t, 0, n) }
    return b.toByteArray()
}

/** 流式音乐：解码线程按块塞进队列，混音线程消费。不整首读进内存。 */
class PenStream(private val path: String, private val looping: () -> Boolean) {
    @Volatile var vol = 1f
    @Volatile var paused = false
    private val blocks = LinkedBlockingQueue<ShortArray>(12)   // 0.1s/块 → 最多约 1.2s 缓冲，避免解码跑飞吃内存
    private val killed = AtomicBoolean(false)
    @Volatile var cur: ShortArray? = null
    @Volatile var curPos = 0
    private val thread = Thread { run() }.apply { isDaemon = true; start() }

    fun alive(): Boolean = !killed.get() && thread.isAlive
    fun kill() { killed.set(true); thread.interrupt() }
    fun poll(): ShortArray? = blocks.poll()

    private fun run() {
        val st = PenMixer.storage ?: return
        while (!killed.get()) {
            try {
                val ins = st.openAssetStream(path) ?: break
                val ogg = com.corrodinggames.rts.java.audio.lwjgl.OggInputStream(ins)
                val rate = ogg.sampleRate.coerceAtLeast(8000)
                val ch = ogg.channels.coerceAtLeast(1)
                val tmp = ByteArray(4096)
                // 每块 4410 输出帧（0.1 秒, 44100Hz 立体声）
                val out = ShortArray(4410 * 2)
                var outN = 0
                var srcBase = 0          // 当前缓冲第一帧的全局源帧号
                var outPos = 0.0         // 下一个输出采样对应的全局源帧位置（小数）
                var pending = ByteArray(0)
                while (!killed.get()) {
                    val n = ogg.read(tmp)
                    if (n <= 0) break
                    val b = ByteArray(pending.size + n)
                    System.arraycopy(pending, 0, b, 0, pending.size)
                    System.arraycopy(tmp, 0, b, pending.size, n)
                    val frames = b.size / (2 * ch)
                    if (frames <= 0) { pending = b; continue }
                    val used = frames * ch * 2
                    pending = b.copyOfRange(used, b.size)
                    var si = outPos.toInt() - srcBase
                    while (si < frames) {
                        val base = si * ch * 2
                        out[outN * 2] = ((b[base].toInt() and 0xff) or (b[base + 1].toInt() shl 8)).toShort()
                        out[outN * 2 + 1] = if (ch > 1) ((b[base + 2].toInt() and 0xff) or (b[base + 3].toInt() shl 8)).toShort() else out[outN * 2]
                        outN++
                        outPos += rate / 44100.0
                        if (outN == 4410) { blocks.put(out.copyOf()); outN = 0 }
                        si = outPos.toInt() - srcBase
                    }
                    srcBase += frames
                }
                if (outN > 0) blocks.put(out.copyOf(outN * 2))
                runCatching { ogg.close() }
            } catch (t: Throwable) {
                if (killed.get()) break
                runCatching { Thread.sleep(200) }
            }
            if (!looping()) break
        }
    }
}
