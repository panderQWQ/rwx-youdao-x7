package penprobe

import com.corrodinggames.rts.gameFramework.Music
import com.corrodinggames.rts.gameFramework.MusicFactory
import com.corrodinggames.rts.gameFramework.MusicManager
import com.corrodinggames.rts.gameFramework.MusicTrack
import io.github.rwx.PlatformStorage

/** 笔上的音乐播放：走同一个 PenMixer；解码线程流式读 OGG（jorbis）。 */
class PenMusicFactory(private val storage: PlatformStorage) : MusicFactory() {
    override fun a(str: String): Music = PenMusic(str, this)
    override fun a(): MusicTrack = PenMusicTrack()
    override fun a(musicManager: MusicManager) { this.musicManager = musicManager }
    override fun release() {}
    override fun isThreaded(): Boolean = false
    fun openStream(path: String) = storage.openAssetStream(path)

    class PenMusic(val p: String, f: PenMusicFactory) : Music(p, f)
}

class PenMusicTrack : MusicTrack() {
    private var music: PenMusicFactory.PenMusic? = null
    private var stream: PenStream? = null
    private var pending = false
    private var loop = false
    private var vol = 1f

    override fun a(music: Music) { this.music = music as PenMusicFactory.PenMusic }
    override fun a(z: Boolean) { loop = z; pending = true }

    override fun a(volume: Float) {
        vol = volume
        if (pending && volume > 0.05f) start()
        stream?.vol = volume
    }

    private fun start() {
        pending = false
        val p = music?.p ?: return
        stopStream()
        val st = PenStream(p) { loop }
        st.vol = vol
        PenMixer.addStream(st)
        stream = st
    }

    private fun stopStream() {
        stream?.let { PenMixer.removeStream(it); it.kill() }
        stream = null
    }

    override fun a() { stream?.paused = true }
    override fun b() { stream?.paused = false }
    override fun d() { stopStream(); pending = false }
    override fun c(): Boolean = stream?.alive() == true
    override fun e() = stopStream()
}
