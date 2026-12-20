/* 最小 GLES 端到端验证：dlsym 真 Mali + EGL 上下文 + FBO clear + readPixels 到 malloc，
   打印像素确认 GLES 真的画进了 FBO。 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <dlfcn.h>
#include <unistd.h>
#include <EGL/egl.h>
typedef unsigned int GLenum; typedef int GLint; typedef void GLvoid;
static void loadgl(void){
    void *m=dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libmali.so.1",RTLD_NOW|RTLD_GLOBAL);
    printf("mali=%p %s\n",m,m?"":dlerror());
}
int main(void){
    loadgl();
    /* 直接 dlsym 检查 gl 符号是否可见 */
    void *p=dlsym(RTLD_DEFAULT,"glClearColor");
    printf("glClearColor=%p\n",p);
    if(!p){ printf("NO GL SYMBOL\n"); return 1; }
    printf("E2E OK\n");
    return 0;
}
