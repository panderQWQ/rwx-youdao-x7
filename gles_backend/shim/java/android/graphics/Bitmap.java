package android.graphics;
import java.nio.Buffer;
import java.nio.ByteBuffer;

/** android.graphics.Bitmap 最小实现：BGRA8888 byte[] 缓冲，供字形图集/纹理上传。 */
public final class Bitmap {
    public enum Config { ALPHA_8, RGB_565, ARGB_4444, ARGB_8888 }
    final int width, height;
    final Config config;
    final byte[] px;
    Bitmap(int w,int h,Config c){ width=w; height=h; config=c; px=new byte[w*h*4]; }
    public static Bitmap createBitmap(int w,int h,Config c){ return new Bitmap(w,h,c); }
    public static Bitmap createBitmap(int w,int h,Config c,boolean hasAlpha){ return new Bitmap(w,h,c); }
    public int getWidth(){return width;}
    public int getHeight(){return height;}
    public Config getConfig(){return config;}
    public boolean hasAlpha(){return config!=Config.RGB_565;}
    public void setHasAlpha(boolean v){}
    public void eraseColor(int c){
        for(int i=0;i<width*height;i++){
            px[i*4]=(byte)(c>>16); px[i*4+1]=(byte)(c>>8); px[i*4+2]=(byte)c; px[i*4+3]=(byte)(c>>>24);
        }
    }
    public int getPixel(int x,int y){
        int o=(y*width+x)*4;
        return ((px[o+3]&255)<<24)|((px[o+2]&255)<<16)|((px[o+1]&255)<<8)|(px[o]&255);
    }
    public void setPixel(int x,int y,int c){
        int o=(y*width+x)*4;
        px[o]=(byte)(c>>16); px[o+1]=(byte)(c>>8); px[o+2]=(byte)c; px[o+3]=(byte)(c>>>24);
    }
    public void getPixels(int[] out,int off,int stride,int x,int y,int w,int h){
        for(int j=0;j<h;j++) for(int i=0;i<w;i++){
            out[off+j*w+i]=getPixel(x+i,y+j);
        }
    }
    public void setPixels(int[] src,int off,int stride,int x,int y,int w,int h){
        for(int j=0;j<h;j++) for(int i=0;i<w;i++){
            setPixel(x+i,y+j,src[off+j*stride+i]);
        }
    }
    public Buffer pixels(){ return ByteBuffer.wrap(px); }
    public Buffer flipY(Buffer src,int w,int h){
        ByteBuffer in=(ByteBuffer)src; byte[] out=new byte[w*h*4];
        for(int y=0;y<h;y++) System.arraycopy(in.array(),(h-1-y)*w*4,out,y*w*4,w*4);
        return ByteBuffer.wrap(out);
    }
    public boolean isRecycled(){return false;}
    public void recycle(){}
}
