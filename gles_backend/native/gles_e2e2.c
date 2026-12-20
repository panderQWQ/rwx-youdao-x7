/* 验证：EGL 上下文 + FBO + glClearColor + readPixels 读回。 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <dlfcn.h>
#include <EGL/egl.h>
typedef unsigned int GLenum; typedef int GLint; typedef unsigned int GLuint; typedef void GLvoid;
#define GL_FRAMEBUFFER 0x8D40 /* 会用 OES 值覆盖 */
#define GL_COLOR_ATTACH 0x8CE0
#define GL_TEXTURE_2D 0x0DE1
#define GL_RGBA 0x1908
#define GL_UNSIGNED_BYTE 0x1401
#define GL_COLOR_BUFFER_BIT 0x4000
static void *gl(const char*n){void*p=dlsym(RTLD_DEFAULT,n);if(!p)printf("MISSING %s\n",n);return p;}
int main(void){
    dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libmali.so.1",RTLD_NOW|RTLD_GLOBAL);
    /* EGL */
    void *egl=dlopen("libEGL.so.1",RTLD_NOW|RTLD_GLOBAL);
    if(!egl) egl=dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libEGL.so.1",RTLD_NOW|RTLD_GLOBAL);
    printf("egl=%p\n",egl);
    void *(*eglGetDisplay)(void*)=dlsym(egl,"eglGetDisplay");
    unsigned (*eglInitialize)(void*,int*,int*)=dlsym(egl,"eglInitialize");
    unsigned (*eglChooseConfig)(void*,const int*,void**,int,int*)=dlsym(egl,"eglChooseConfig");
    void *(*eglCreateContext)(void*,void*,void*,const int*)=dlsym(egl,"eglCreateContext");
    unsigned (*eglMakeCurrent)(void*,void*,void*,void*)=dlsym(egl,"eglMakeCurrent");
    void *dpy=eglGetDisplay(NULL); int ma,mi;
    printf("eglInit=%d\n",eglInitialize(dpy,&ma,&mi));
    int cfgAttr[]={0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038};
    void*cfg; int n;
    eglChooseConfig(dpy,cfgAttr,&cfg,1,&n);
    printf("configs=%d\n",n);
    int ctxAttr[]={0x3098,2,0x3038}; /* ES2 */
    void *ctx=eglCreateContext(dpy,cfg,NULL,ctxAttr);
    printf("ctx=%p makecurrent=%d\n",ctx,eglMakeCurrent(dpy,NULL,NULL,ctx));
    /* GL 函数 */
    void (*glGenFramebuffers)(int,GLuint*)=gl("glGenFramebuffersOES");
    if(!glGenFramebuffers) glGenFramebuffers=gl("glGenFramebuffers");
    void (*glBindFramebuffer)(GLenum,GLuint)=gl("glBindFramebufferOES");
    if(!glBindFramebuffer) glBindFramebuffer=gl("glBindFramebuffer");
    void (*glGenTextures)(int,GLuint*)=gl("glGenTextures");
    void (*glBindTexture)(GLenum,GLuint)=gl("glBindTexture");
    void (*glTexParameteri)(GLenum,GLenum,GLint)=gl("glTexParameteri");
    void (*glTexImage2D)(GLenum,GLint,GLint,int,int,GLint,GLenum,GLenum,const void*)=gl("glTexImage2D");
    void (*glFramebufferTexture2D)(GLenum,GLenum,GLenum,GLuint,GLint)=gl("glFramebufferTexture2DOES");
    if(!glFramebufferTexture2D) glFramebufferTexture2D=gl("glFramebufferTexture2D");
    void (*glClearColor)(float,float,float,float)=gl("glClearColor");
    void (*glClear)(GLenum)=gl("glClear");
    void (*glReadPixels)(int,int,int,int,GLenum,GLenum,void*)=gl("glReadPixels");
    const unsigned char*(*glGetString)(GLenum)=gl("glGetString");
    printf("renderer=%s\n",glGetString(0x1F01));
    unsigned (*glGetError2)(void)=gl("glGetError");
    GLuint fbo=999,tex=999;
    glGenFramebuffers(1,&fbo); printf("fbo id=%u err=%x\n",fbo,glGetError2());
    glBindFramebuffer(GL_FRAMEBUFFER,fbo); printf("bind err=%x\n",glGetError2());
    glGenTextures(1,&tex); printf("tex id=%u err=%x\n",tex,glGetError2());
    glBindTexture(GL_TEXTURE_2D,tex);
    glTexParameteri(GL_TEXTURE_2D,0x2801,0x2600); glTexParameteri(GL_TEXTURE_2D,0x2800,0x2600);
    printf("texparam err=%x\n",glGetError2());
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA,64,64,0,GL_RGBA,GL_UNSIGNED_BYTE,NULL);
    printf("teximage err=%x\n",glGetError2());
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACH,GL_TEXTURE_2D,tex,0);
    unsigned (*glCheckFramebufferStatus)(GLenum)=gl("glCheckFramebufferStatusOES");
    if(!glCheckFramebufferStatus) glCheckFramebufferStatus=gl("glCheckFramebufferStatus");
    unsigned (*glGetError)(void)=gl("glGetError");
    printf("fboStatus=%x (期望 8CD5) err=%x\n",glCheckFramebufferStatus(GL_FRAMEBUFFER),glGetError());
    glClearColor(1.0f,0.0f,0.0f,1.0f); glClear(GL_COLOR_BUFFER_BIT);
    printf("after clear err=%x\n",glGetError());
    unsigned char px[16];
    glReadPixels(0,0,1,1,GL_RGBA,GL_UNSIGNED_BYTE,px);
    printf("pixel=%d,%d,%d,%d (期望 255,0,0,255)\n",px[0],px[1],px[2],px[3]);
    return 0;
}
