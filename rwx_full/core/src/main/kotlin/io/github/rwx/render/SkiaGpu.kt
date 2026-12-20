package io.github.rwx.render

import org.jetbrains.skia.DirectContext

/**
 * Optional GPU DirectContext shared by Skia textures.
 *
 * When non-null, SkiaTexture allocates its surface as a GPU render target instead of a
 * raster bitmap, so texture uploads/readbacks disappear from the per-frame path.
 * When null (default, and on machines without GL) everything stays CPU raster.
 */
object SkiaGpu {
    @JvmStatic
    var context: DirectContext? = null
}
