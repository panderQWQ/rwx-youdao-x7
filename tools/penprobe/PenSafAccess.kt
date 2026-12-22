// 笔上的「存储目录」支持：原版在安卓上必须靠 SAF（Storage Access Framework）。
// 我们在设置里选了外部存储目录后，外部存储路径会存成 ".../saf-xxxx.[saflink]/..."；
// 没有 SafPlatformAccess 的话 SafPlatformBridge 全部返回 null，选完也不生效。
// 这里用普通 java.io 实现同一套接口（路径里的 [saflink] 段映射回我们记下的目录）。
package penprobe

import io.github.rwx.SafPlatformAccess
import io.github.rwx.SafPlatformBridge
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.io.OutputStream

object PenSafAccess : SafPlatformAccess {
    private val roots = java.util.concurrent.ConcurrentHashMap<String, File>()

    private fun parse(path: String): Pair<File, String>? {
        val idx = path.indexOf(SafPlatformBridge.SAF_LINK_SUFFIX)
        if (idx < 0) return null
        val key = path.substring(0, idx + SafPlatformBridge.SAF_LINK_SUFFIX.length).substringAfterLast('/')
        val root = roots[key] ?: return null
        var rel = path.substring(idx + SafPlatformBridge.SAF_LINK_SUFFIX.length).trim('/')
        if (rel.contains("..")) return null
        return root to rel
    }

    override fun registerTree(uri: String): String? = runCatching {
        val raw = uri.removePrefix("penfs://").removePrefix("file://")
        val f = File(raw)
        if (!f.isDirectory) return null
        val key = "saf-" + uri.hashCode().toUInt().toString(16) + SafPlatformBridge.SAF_LINK_SUFFIX
        roots[key] = f
        "/$key"
    }.getOrNull()

    override fun exists(path: String): Boolean = parse(path)?.let { File(it.first, it.second).exists() } == true
    override fun isDirectory(path: String): Boolean = parse(path)?.let { File(it.first, it.second).isDirectory } == true
    override fun createDirectory(path: String): Boolean = parse(path)?.let { File(it.first, it.second).mkdirs() } == true
    override fun list(path: String): Array<String>? =
        parse(path)?.let { File(it.first, it.second).list() }

    override fun size(path: String): Long = parse(path)?.let { File(it.first, it.second).length() } ?: -1L
    override fun lastModified(path: String): Long = parse(path)?.let { File(it.first, it.second).lastModified() } ?: 0L

    override fun openInput(path: String): InputStream? =
        parse(path)?.let { runCatching { FileInputStream(File(it.first, it.second)) }.getOrNull() }

    override fun openOutput(path: String, append: Boolean): OutputStream? =
        parse(path)?.let { p ->
            val f = File(p.first, p.second)
            f.parentFile?.mkdirs()
            runCatching { FileOutputStream(f, append) }.getOrNull()
        }

    override fun rename(sourcePath: String, targetPath: String): Boolean {
        val s = parse(sourcePath) ?: return false
        val t = parse(targetPath) ?: return false
        return File(s.first, s.second).renameTo(File(t.first, t.second))
    }

    override fun delete(path: String): Boolean =
        parse(path)?.let { File(it.first, it.second).delete() } == true
}
