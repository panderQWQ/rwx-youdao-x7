import org.jetbrains.skia.*;

public class SkiaTest {
    public static void main(String[] a) throws Exception {
        System.setProperty("java.awt.headless", "true");
        Surface s = Surface.Companion.makeRasterN32Premul(200, 60);
        Canvas c = s.getCanvas();
        c.clear(0xFF101018);
        Paint p = new Paint();
        p.setColor(0xFFCDBFE7);
        c.drawCircle(30, 30, 20, p);
        Bitmap bm = new Bitmap();
        bm.allocN32Pixels(200, 60, false);
        s.readPixels(bm, 0, 0);
        byte[] px = bm.readPixels(bm.getImageInfo(), bm.getRowBytes(), 0, 0);
        System.out.println("skia ok, pixels=" + (px == null ? -1 : px.length));
        java.nio.file.Files.write(java.nio.file.Paths.get("/userdisk/java/skia_test.raw"), px);
    }
}
