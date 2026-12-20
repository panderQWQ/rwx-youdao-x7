package android.opengl;
/** 原版渲染器用到的 android.opengl.Matrix 子集（纯 Java 实现）。 */
public final class Matrix {
    private Matrix() {}
    public static void setIdentityM(float[] m, int o) {
        for (int i=0;i<16;i++) m[o+i]=0f;
        m[o]=m[o+5]=m[o+10]=m[o+15]=1f;
    }
    public static void scaleM(float[] m, int o, float x, float y, float z) {
        for (int i=0;i<4;i++){ m[o+i]*=x; m[o+4+i]*=y; m[o+8+i]*=z; m[o+12+i]*=1f; }
    }
    public static void translateM(float[] m, int o, float x, float y, float z) {
        for (int i=0;i<4;i++){
            m[o+12+i]=m[o+i]*x+m[o+4+i]*y+m[o+8+i]*z+m[o+12+i];
        }
    }
    public static void orthoM(float[] m, int o, float l,float r,float b,float t,float n,float f){
        float w=r-l,h=t-b,d=f-n;
        setIdentityM(m,o);
        m[o]=2f/w; m[o+5]=2f/h; m[o+10]=-2f/d; m[o+15]=1f;
        m[o+12]=-(r+l)/w; m[o+13]=-(t+b)/h; m[o+14]=-(f+n)/d;
    }
}
