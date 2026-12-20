import java.nio.ByteBuffer;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;

/** host 侧验证：把 direct ByteBuffer 的地址传给 ofd.Main.render（零拷贝路径）。 */
public class Runner3 {
    public static void main(String[] a) throws Exception {
        int w = 960, h = 266;
        long frames = a.length > 0 ? Long.parseLong(a[0]) : 60;
        String out = a.length > 1 ? a[1] : "probe.png";
        System.setProperty("java.awt.headless", "true");
        ofd.Main.init(w, h);
        ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
        java.lang.reflect.Field f = java.nio.Buffer.class.getDeclaredField("address");
        f.setAccessible(true);
        long addr = f.getLong(buf);
        long t0 = System.nanoTime();
        for (long i = 0; i < frames; i++) ofd.Main.render(addr, w, h, w * 4, 1f / 60f);
        long ms = (System.nanoTime() - t0) / 1000000L;
        System.out.println("frames=" + frames + " ms=" + ms + " fps=" + (frames * 1000.0 / ms));
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int[] px = new int[w * h];
        buf.clear(); buf.order(java.nio.ByteOrder.LITTLE_ENDIAN).asIntBuffer().get(px);
        img.setRGB(0, 0, w, h, px, 0, w);
        ImageIO.write(img, "png", new File(out));
        System.out.println("wrote " + out);
    }
}
