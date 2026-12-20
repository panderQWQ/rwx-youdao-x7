package android.opengl;

import java.nio.Buffer;

public final class GLES20 {
    static {
        String dir = System.getProperty("rwx.libdir", "/tmp");
        System.load(dir + "/libgles_jni.so");
        if (nativeInit() != 1) System.err.println("[gles] nativeInit FAILED");
    }

    public static final int GL_VERTEX_SHADER=35633, GL_FRAGMENT_SHADER=35632;
    public static final int GL_COMPILE_STATUS=35713, GL_LINK_STATUS=35714;
    public static final int GL_TEXTURE_2D=3553, GL_TEXTURE_MIN_FILTER=10241, GL_TEXTURE_MAG_FILTER=10240;
    public static final int GL_LINEAR=9729, GL_NEAREST=9728, GL_TEXTURE_WRAP_S=10242, GL_TEXTURE_WRAP_T=10243;
    public static final int GL_CLAMP_TO_EDGE=33071, GL_UNPACK_ALIGNMENT=3317;
    public static final int GL_RGBA=6408, GL_UNSIGNED_BYTE=5121, GL_BLEND=3042;
    public static final int GL_SRC_ALPHA=770, GL_ONE_MINUS_SRC_ALPHA=771, GL_ONE=1, GL_ZERO=0;
    public static final int GL_COLOR_BUFFER_BIT=16384, GL_TRIANGLE_STRIP=5, GL_TRIANGLES=4;
    public static final int GL_ARRAY_BUFFER=34962, GL_STATIC_DRAW=35044, GL_DYNAMIC_DRAW=35048, GL_FLOAT=5126;
    public static final int GL_SCISSOR_TEST=3089, GL_TEXTURE0=33984, GL_MAX_TEXTURE_SIZE=3379;
    public static final int GL_FRAMEBUFFER=36160, GL_COLOR_ATTACHMENT0=36064, GL_FRAMEBUFFER_COMPLETE=36053;

    public static native void glActiveTexture(int p0);
    public static native void glAttachShader(int p0, int p1);
    public static native void glBindAttribLocation(int p0, int p1, String p2);
    public static native void glBindBuffer(int p0, int p1);
    public static native void glBindFramebuffer(int p0, int p1);
    public static native void glBindTexture(int p0, int p1);
    public static native void glBlendColor(float p0, float p1, float p2, float p3);
    public static native void glBlendFunc(int p0, int p1);
    public static native void glBlendFuncSeparate(int p0, int p1, int p2, int p3);
    public static native void glBufferData(int p0, int p1, Buffer p2, int p3);
    public static native int glCheckFramebufferStatus(int p0);
    public static native void glClear(int p0);
    public static native void glClearColor(float p0, float p1, float p2, float p3);
    public static native void glCompileShader(int p0);
    public static native int glCreateProgram();
    public static native int glCreateShader(int p0);
    public static native void glDeleteBuffers(int p0, int[] p1, int p2);
    public static native void glDeleteFramebuffers(int p0, int[] p1, int p2);
    public static native void glDeleteProgram(int p0);
    public static native void glDeleteShader(int p0);
    public static native void glDeleteTextures(int p0, int[] p1, int p2);
    public static native void glDisable(int p0);
    public static native void glDisableVertexAttribArray(int p0);
    public static native void glDrawArrays(int p0, int p1, int p2);
    public static native void glDrawElements(int p0, int p1, int p2, int p3);
    public static native void glDrawElements(int p0, int p1, int p2, Buffer p3);
    public static native void glEnable(int p0);
    public static native void glEnableVertexAttribArray(int p0);
    public static native void glFramebufferTexture2D(int p0, int p1, int p2, int p3, int p4);
    public static native void glGenBuffers(int p0, int[] p1, int p2);
    public static native void glGenFramebuffers(int p0, int[] p1, int p2);
    public static native void glGenTextures(int p0, int[] p1, int p2);
    public static native int glGetAttribLocation(int p0, String p1);
    public static native int glGetError();
    public static native String glGetProgramInfoLog(int p0);
    public static native void glGetProgramiv(int p0, int p1, int[] p2, int p3);
    public static native String glGetShaderInfoLog(int p0);
    public static native void glGetShaderiv(int p0, int p1, int[] p2, int p3);
    public static native int glGetUniformLocation(int p0, String p1);
    public static native void glGetIntegerv(int p0, int[] p1);
    public static native void glLineWidth(float p0);
    public static native void glLinkProgram(int p0);
    public static native void glScissor(int p0, int p1, int p2, int p3);
    public static native void glShaderSource(int p0, String p1);
    public static native void glTexImage2D(int p0, int p1, int p2, int p3, int p4, int p5, int p6, int p7, Buffer p8);
    public static native void glTexParameterf(int p0, int p1, float p2);
    public static native void glTexParameteri(int p0, int p1, int p2);
    public static native void glUniform1f(int p0, float p1);
    public static native void glUniform1i(int p0, int p1);
    public static native void glUniform2f(int p0, float p1, float p2);
    public static native void glUniform4f(int p0, float p1, float p2, float p3, float p4);
    public static native void glUniform4fv(int p0, int p1, float[] p2);
    public static native void glUniformMatrix4fv(int p0, int p1, boolean p2, float[] p3, int p4);
    public static native void glUseProgram(int p0);
    public static native void glVertexAttribPointer(int p0, int p1, int p2, boolean p3, int p4, Buffer p5);
    public static native void glViewport(int p0, int p1, int p2, int p3);
    public static native void glPixelStorei(int p0, int p1);
    public static native void glFinish();
    public static native void glTexSubImage2D(int p0, int p1, int p2, int p3, int p4, int p5, int p6, int p7, Buffer p8);
    public static native void glReadPixels(int p0, int p1, int p2, int p3, int p4, int p5, Buffer p6);
    public static native void glFlush();
    public static native int nativeInit();
    public static native boolean nativeReadPixels(long addr, int w, int h);
}
