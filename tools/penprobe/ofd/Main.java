package ofd;

/** 入口 shim：RWX_GLES=1 时走纯 GLES 后端，否则走原 Skia 后端。 */
public final class Main {
    private static final boolean GLES = "1".equals(System.getenv("RWX_GLES"));
    public static void init(int w, int h) {
        if (GLES) penprobe.GlesProbe.init(w, h); else penprobe.Probe.init(w, h);
    }
    public static void touch(int phase, int slot, float x, float y) {
        if (GLES) penprobe.GlesProbe.touch(phase, slot, x, y); else penprobe.Probe.touch(phase, slot, x, y);
    }
    public static void key(int down, int code) {
        if (GLES) penprobe.GlesProbe.key(down, code); else penprobe.Probe.key(down, code);
    }
    public static void render(long addr, int w, int h, int stride, float dt) {
        if (GLES) penprobe.GlesProbe.render(addr, w, h, stride, dt); else penprobe.Probe.render(addr, w, h, stride, dt);
    }
}
