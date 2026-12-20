import android.opengl.GLES20;
import java.nio.*;
public class GlesSmoke {
    public static void main(String[] a) {
        int r = GLES20.nativeInit();
        System.out.println("nativeInit=" + r);
        if (r != 1) System.exit(2);
        // 建 FBO + 纹理
        int[] fbo=new int[1], tex=new int[1];
        GLES20.glGenFramebuffers(1,fbo,0);
        GLES20.glBindFramebuffer(36160,fbo[0]);
        GLES20.glGenTextures(1,tex,0);
        GLES20.glBindTexture(3553,tex[0]);
        GLES20.glTexParameteri(3553,0x2801,0x2600);
        GLES20.glTexParameteri(3553,0x2800,0x2600);
        GLES20.glTexImage2D(3553,0,6408,64,64,0,6408,5121,null);
        GLES20.glFramebufferTexture2D(36160,36064,3553,tex[0],0);
        int status=GLES20.glCheckFramebufferStatus(36160);
        System.out.println("fboStatus=" + Integer.toHexString(status));
        System.out.println("glError=" + GLES20.glGetError());
        GLES20.glClearColor(1f,0f,0f,1f);
        GLES20.glClear(16384);
        ByteBuffer pb=ByteBuffer.allocateDirect(4).order(ByteOrder.nativeOrder());
        GLES20.glReadPixels(0,0,1,1,6408,5121,pb);
        System.out.println("pixel="+(pb.get(0)&255)+","+(pb.get(1)&255)+","+(pb.get(2)&255)+","+(pb.get(3)&255));
        System.out.println("SMOKE OK");
    }
}
