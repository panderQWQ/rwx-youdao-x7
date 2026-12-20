import java.nio.ByteBuffer;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;

public class Runner2 {
    public static void main(String[] a) throws Exception {
        int w = 960, h = 266;
        long frames = a.length > 0 ? Long.parseLong(a[0]) : 60;
        String out = a.length > 1 ? a[1] : "probe.png";
        System.setProperty("java.awt.headless", "true");
        ofd.Main.init(w, h);
        ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
        for (long i = 0; i < frames; i++) ofd.Main.render(buf, w, h, w * 4, 1f / 60f);
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int[] px = new int[w * h];
        buf.clear(); buf.asIntBuffer().get(px);
        img.setRGB(0, 0, w, h, px, 0, w);
        ImageIO.write(img, "png", new File(out));
        System.out.println("wrote " + out);
    }
}
