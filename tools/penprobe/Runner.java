import java.io.File;
import java.nio.ByteBuffer;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;

public class Runner {
    public static void main(String[] a) throws Exception {
        int w = 960, h = 266;
        long frames = a.length > 0 ? Long.parseLong(a[0]) : 30;
        String out = a.length > 1 ? a[1] : "/tmp/probe.png";
        System.setProperty("java.awt.headless", "true");
        System.out.println("calling init"); penprobe.Probe.init(w, h); System.out.println("init done");
        ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
        for (long i = 0; i < frames; i++) {
            if (i % 5 == 0) System.out.println("frame " + i);
            penprobe.Probe.render(buf, w, h, w * 4, 1f / 60f);
        }
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int[] px = new int[w * h];
        buf.clear();
        buf.asIntBuffer().get(px);
        img.setRGB(0, 0, w, h, px, 0, w);
        ImageIO.write(img, "png", new File(out));
        System.out.println("wrote " + out);
    }
}
