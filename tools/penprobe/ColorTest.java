import org.jetbrains.skia.*;
import java.nio.ByteBuffer;

public class ColorTest {
    public static void main(String[] a) throws Exception {
        int w = 16, h = 4;
        ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
        java.lang.reflect.Field f = java.nio.Buffer.class.getDeclaredField("address");
        f.setAccessible(true);
        long addr = f.getLong(buf);
        for (ColorType ct : new ColorType[]{ColorType.BGRA_8888, ColorType.RGBA_8888}) {
            for (int i = 0; i < buf.capacity(); i++) buf.put(i, (byte)0);
            buf.clear();
            Surface s = Surface.Companion.makeRasterDirect(
                new ImageInfo(w, h, ct, ColorAlphaType.PREMUL, null), addr, w * 4);
            Paint p = new Paint();
            p.setColor(0xFF112233);   // ARGB: R=0x11 G=0x22 B=0x33
            s.getCanvas().clear(0xFF000000);
            s.getCanvas().drawRect(Rect.makeWH(w, h), p);
            System.out.print(ct + " -> bytes:");
            for (int i = 0; i < 4; i++) System.out.printf(" %d", buf.get(i) & 255);
            System.out.println();
            s.close();
        }
    }
}
