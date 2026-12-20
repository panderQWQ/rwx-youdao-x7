package android.opengl;
import android.graphics.Bitmap;
import java.nio.Buffer;
/** GLUtils 子集：把 Bitmap 像素交给 GLES20.glTexImage2D。 */
public final class GLUtils {
    private GLUtils() {}
    public static int getInternalFormat(Bitmap b){ return 6408; }
    public static int getType(Bitmap b){ return 5121; }
    public static void texImage2D(int target,int level,Bitmap b,int border,boolean flipped){
        Buffer px = b.pixels();
        if (flipped) px = b.flipY(px, b.getWidth(), b.getHeight());
        GLES20.glTexImage2D(target, level, 6408, b.getWidth(), b.getHeight(), border,
                            6408, 5121, px);
    }
    public static void texSubImage2D(int target,int level,int xoff,int yoff,Bitmap b,boolean flipped){
        Buffer px = b.pixels();
        if (flipped) px = b.flipY(px, b.getWidth(), b.getHeight());
        GLES20.glTexSubImage2D(target, level, xoff, yoff, b.getWidth(), b.getHeight(),
                               6408, 5121, px);
    }
}
