package android.opengl;

import java.nio.Buffer;

public final class GLES11Ext {
    static {
        String dir = System.getProperty("rwx.libdir", "/tmp");
        System.load(dir + "/libgles_jni.so");
    }

    public static native void glGenFramebuffersOES(int p0, int[] p1, int p2);
    public static native void glBindFramebufferOES(int p0, int p1);
    public static native void glFramebufferTexture2DOES(int p0, int p1, int p2, int p3, int p4);
    public static native int glCheckFramebufferStatusOES(int p0);
    public static native void glDeleteFramebuffersOES(int p0, int[] p1, int p2);
}
