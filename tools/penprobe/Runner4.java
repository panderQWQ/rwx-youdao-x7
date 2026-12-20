import java.nio.ByteBuffer;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.File;

/** host 侧验证：原版 AppSession + Compose 界面离屏渲染。 */
public class Runner4 {
    public static void main(String[] a) throws Exception {
        int w = 960, h = 266;
        long frames = a.length > 0 ? Long.parseLong(a[0]) : 120;
        long sleepMs = a.length > 2 ? Long.parseLong(a[2]) : 16;
        String out = a.length > 1 ? a[1] : "ui.png";
        System.setProperty("java.awt.headless", "true");
        ofd.Main.init(w, h);
        ByteBuffer buf = ByteBuffer.allocateDirect(w * h * 4);
        java.lang.reflect.Field f = java.nio.Buffer.class.getDeclaredField("address");
        f.setAccessible(true);
        long addr = f.getLong(buf);
        for (long i = 0; i < frames; i++) {
            ofd.Main.render(addr, w, h, w * 4, 1f / 60f);
            if (sleepMs > 0) Thread.sleep(sleepMs);
            if (i % 40 == 0 && penprobe.PenApp.state() != null) {
                io.github.rwx.ui.AppUiState st = penprobe.PenApp.state();
                System.out.println("f" + i + " screen=" + st.getScreen() + " enabled=" + st.getComposeEnabled()
                    + " show=" + st.getShowComposeOverlay() + " loading=" + (st.getLoading() != null)
                    + " tick=" + penprobe.PenApp.hasTick() + " bg=" + st.getMenuBackgroundVisible());
            }
        }
        BufferedImage img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        int[] px = new int[w * h];
        buf.clear(); buf.order(java.nio.ByteOrder.LITTLE_ENDIAN).asIntBuffer().get(px);
        img.setRGB(0, 0, w, h, px, 0, w);
        penprobe.PenApp.setDebugOverlayPath(out + ".overlay.png");
        ofd.Main.render(addr, w, h, w * 4, 1f/60f);
        ImageIO.write(img, "png", new File(out));
        System.out.println("wrote " + out + " state=" + (penprobe.PenApp.state() == null ? "null" : penprobe.PenApp.state().getScreen()));
    }
}
