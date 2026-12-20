package ofd;

import java.awt.*;
import java.awt.image.BufferedImage;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** 伪桌面最小原型：把 Java2D 画面写进 OpenFalcon 的 ARGB32 帧缓冲。 */
public final class Main {
    private static int W, H;
    private static BufferedImage img;
    private static Graphics2D g;
    private static int[] px;
    private static long t0 = System.nanoTime();
    private static int clicks = 0;

    public static void init(int w, int h) {
        W = w; H = h;
        img = new BufferedImage(w, h, BufferedImage.TYPE_INT_ARGB);
        g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        px = new int[w * h];
    }

    public static void touch(int phase, int slot, float x, float y) {
        if (phase == 0) clicks++;
        System.out.println("touch " + phase + " " + x + "," + y);
    }

    public static void key(int down, int code) { }

    public static void render(ByteBuffer buf, int w, int h, int stride, float dt) {
        // 背景
        g.setColor(new Color(20, 24, 34));
        g.fillRect(0, 0, w, h);
        // 顶部标题（渐变）
        g.setPaint(new GradientPaint(0, 0, new Color(205, 192, 231), w, 0, new Color(120, 96, 220)));
        g.setFont(new Font("SansSerif", Font.BOLD, 44));
        g.drawString("RWX", 24, 54);
        g.setColor(new Color(116, 117, 114));
        g.setFont(new Font("SansSerif", Font.PLAIN, 15));
        g.drawString("Java2D \u4f2a\u684c\u9762 on X7  " + w + "x" + h + "  clicks=" + clicks, 150, 46);
        // 一排图标方块
        for (int i = 0; i < 8; i++) {
            int x = 24 + i * 112, y = 96;
            g.setColor(new Color(13, 12, 17));
            g.fillRoundRect(x, y, 100, 88, 14, 14);
            g.setColor(new Color(60, 60, 72));
            g.drawRoundRect(x, y, 100, 88, 14, 14);
            g.setColor(new Color(230, 230, 240));
            g.setFont(new Font("SansSerif", Font.PLAIN, 18));
            String s = "\u5e94\u7528" + (i + 1);
            int tw = g.getFontMetrics().stringWidth(s);
            g.drawString(s, x + (100 - tw) / 2, y + 52);
        }
        // 底部滚动条
        g.setColor(new Color(40, 40, 48));
        g.fillRoundRect(24, h - 26, w - 48, 8, 4, 4);
        g.setColor(new Color(205, 192, 231));
        g.fillRoundRect(24, h - 26, (w - 48) / 3, 8, 4, 4);
        // 时间
        long ms = (System.nanoTime() - t0) / 1000000L;
        g.setFont(new Font("SansSerif", Font.PLAIN, 13));
        g.setColor(new Color(150, 160, 180));
        g.drawString(ms + " ms", w - 70, 20);

        g.dispose();
        img.getRGB(0, 0, w, h, px, 0, w);
        ByteBuffer out = buf.order(ByteOrder.LITTLE_ENDIAN);
        out.asIntBuffer().put(px);
        g = img.createGraphics();
    }
}
