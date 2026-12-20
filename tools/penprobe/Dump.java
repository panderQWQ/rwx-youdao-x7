import java.nio.ByteBuffer;
public class Dump {
    public static void main(String[] a) throws Exception {
        System.setProperty("java.awt.headless","true");
        int w=960,h=266;
        ofd.Main.init(w,h);
        ByteBuffer buf = ByteBuffer.allocateDirect(w*h*4);
        java.lang.reflect.Field f = java.nio.Buffer.class.getDeclaredField("address");
        f.setAccessible(true);
        long addr = f.getLong(buf);
        for (int i=0;i<60;i++) ofd.Main.render(addr,w,h,w*4,1/60f);
        buf.clear();
        int p = (10* w + 10) * 4;
        System.out.printf("bytes: %d %d %d %d%n", buf.get(p)&255, buf.get(p+1)&255, buf.get(p+2)&255, buf.get(p+3)&255);
    }
}
