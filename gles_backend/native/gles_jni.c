#include <jni.h>

#include <dlfcn.h>

#include <stdint.h>

#include <stdio.h>

#include <string.h>



/* RWX GLES20 JNI：打到真 Mali。函数指针 typedef 精确匹配 AAPCS64：float 走 v 寄存器。 */

static void *g_mali = NULL;

static void *gles_proc(const char *name) {

    void *p = dlsym(RTLD_DEFAULT, name);

    if (p) return p;

    if (!g_mali) g_mali = dlopen("libmali.so.1", RTLD_NOW | RTLD_GLOBAL);

    return g_mali ? dlsym(g_mali, name) : NULL;

}



/* 自建 ES3 surfaceless 上下文（SDK 的 ES2 上下文不支持核心 FBO）。返回 1=成功。 */

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_nativeInit(JNIEnv *env, jclass cls) {

    static int inited = 0;

    if (inited) return 1;

    if (!g_mali) g_mali = dlopen("libmali.so.1", RTLD_NOW | RTLD_GLOBAL);

    if (!g_mali) g_mali = dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libmali.so.1", RTLD_NOW | RTLD_GLOBAL);

    void *ed = dlopen("libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);

    if (!ed) ed = dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);

    if (!ed || !g_mali) { fprintf(stderr,"[gles] dlopen EGL/mali failed\n"); return 0; }

    void *(*eglGetDisplay)(void*) = (void*(*)(void*))dlsym(ed,"eglGetDisplay");

    unsigned (*eglInitialize)(void*,int*,int*) = (unsigned(*)(void*,int*,int*))dlsym(ed,"eglInitialize");

    unsigned (*eglChooseConfig)(void*,const int*,void**,int,int*) = (unsigned(*)(void*,const int*,void**,int,int*))dlsym(ed,"eglChooseConfig");

    void *(*eglCreateContext)(void*,void*,void*,const int*) = (void*(*)(void*,void*,void*,const int*))dlsym(ed,"eglCreateContext");

    unsigned (*eglMakeCurrent)(void*,void*,void*,void*) = (unsigned(*)(void*,void*,void*,void*))dlsym(ed,"eglMakeCurrent");

    void *(*eglBindAPI)(unsigned) = (void*(*)(unsigned))dlsym(ed,"eglBindAPI");

    if (eglBindAPI) eglBindAPI(0x30A0u);

    void *dpy = eglGetDisplay(NULL); int ma,mi;

    if (!dpy || eglInitialize(dpy,&ma,&mi)!=1u) { fprintf(stderr,"[gles] eglInit failed\n"); return 0; }

    int attr[]={0x3040,0x0004,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038};

    void *cfg=NULL; int nc=0;

    eglChooseConfig(dpy,attr,&cfg,1,&nc);

    if (!cfg) { fprintf(stderr,"[gles] no ES3 config\n"); return 0; }

    int cattr[]={0x3098,3,0x3038};

    void *ctx=eglCreateContext(dpy,cfg,NULL,cattr);

    if (!ctx || eglMakeCurrent(dpy,NULL,NULL,ctx)!=1u) { fprintf(stderr,"[gles] ctx/makecurrent failed\n"); return 0; }

    inited=1;

    fprintf(stderr,"[gles] ES3 surfaceless context ready\n");

    return 1;

}



/* 把 FBO 内容读回裸地址（SHM）。 */

JNIEXPORT jboolean JNICALL Java_android_opengl_GLES20_nativeReadPixels(JNIEnv *env, jclass cls, jlong addr, jint w, jint h) {

    if (!addr) return 0;

    typedef void (*GLRP)(int,int,int,int,unsigned int,unsigned int,void*);

    GLRP fn=(GLRP)gles_proc("glReadPixels");

    if (!fn) return 0;

    fn(0,0,w,h,0x1908u,0x1401u,(void*)(intptr_t)addr);

    /* GLES 读回是 RGBA，SHM 期望 BGRA：原地交换 R/B */

    unsigned char *p = (unsigned char*)(intptr_t)addr;

    for (int i = 0; i < w*h; ++i) { unsigned char t = p[i*4]; p[i*4] = p[i*4+2]; p[i*4+2] = t; }

    return 1;

}



JNIEXPORT void JNICALL Java_android_opengl_GLES20_glActiveTexture(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glActiveTexture");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glAttachShader(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glAttachShader");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBindAttribLocation(JNIEnv *env, jclass cls, jint p0, jint p1, jstring p2) {
    typedef void (*GLFN)(int p0, int p1, const char* p2);
    GLFN fn = (GLFN)gles_proc("glBindAttribLocation");
    const char *cstr_p2 = p2 ? (*env)->GetStringUTFChars(env,p2,NULL) : NULL;
    if (fn) fn(p0, p1, cstr_p2);
    if (p2 && cstr_p2) (*env)->ReleaseStringUTFChars(env,p2,cstr_p2);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBindBuffer(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glBindBuffer");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBindFramebuffer(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glBindFramebuffer");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBindTexture(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glBindTexture");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBlendColor(JNIEnv *env, jclass cls, jfloat p0, jfloat p1, jfloat p2, jfloat p3) {
    typedef void (*GLFN)(float p0, float p1, float p2, float p3);
    GLFN fn = (GLFN)gles_proc("glBlendColor");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBlendFunc(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glBlendFunc");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBlendFuncSeparate(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3);
    GLFN fn = (GLFN)gles_proc("glBlendFuncSeparate");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glBufferData(JNIEnv *env, jclass cls, jint p0, jint p1, jobject p2, jint p3) {
    typedef void (*GLFN)(int p0, int p1, void* p2, int p3);
    GLFN fn = (GLFN)gles_proc("glBufferData");
    void *buf_p2 = p2 ? (*env)->GetDirectBufferAddress(env,p2) : NULL;
    if (fn) fn(p0, p1, buf_p2, p3);
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glCheckFramebufferStatus(JNIEnv *env, jclass cls, jint p0) {
    typedef unsigned int (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glCheckFramebufferStatus");
    jint _r = fn ? (jint)fn(p0) : 0;
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glClear(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glClear");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glClearColor(JNIEnv *env, jclass cls, jfloat p0, jfloat p1, jfloat p2, jfloat p3) {
    typedef void (*GLFN)(float p0, float p1, float p2, float p3);
    GLFN fn = (GLFN)gles_proc("glClearColor");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glCompileShader(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glCompileShader");
    if (fn) fn(p0);
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glCreateProgram(JNIEnv *env, jclass cls) {
    typedef unsigned int (*GLFN)(void);
    GLFN fn = (GLFN)gles_proc("glCreateProgram");
    jint _r = fn ? (jint)fn() : 0;
    return _r;
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glCreateShader(JNIEnv *env, jclass cls, jint p0) {
    typedef unsigned int (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glCreateShader");
    jint _r = fn ? (jint)fn(p0) : 0;
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDeleteBuffers(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glDeleteBuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDeleteFramebuffers(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glDeleteFramebuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDeleteProgram(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glDeleteProgram");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDeleteShader(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glDeleteShader");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDeleteTextures(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glDeleteTextures");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDisable(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glDisable");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDisableVertexAttribArray(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glDisableVertexAttribArray");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDrawArrays(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2) {
    typedef void (*GLFN)(int p0, int p1, int p2);
    GLFN fn = (GLFN)gles_proc("glDrawArrays");
    if (fn) fn(p0, p1, p2);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glDrawElements(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3);
    GLFN fn = (GLFN)gles_proc("glDrawElements");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glEnable(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glEnable");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glEnableVertexAttribArray(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glEnableVertexAttribArray");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glFramebufferTexture2D(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3, jint p4) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3, int p4);
    GLFN fn = (GLFN)gles_proc("glFramebufferTexture2D");
    if (fn) fn(p0, p1, p2, p3, p4);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGenBuffers(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glGenBuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGenFramebuffers(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glGenFramebuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGenTextures(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glGenTextures");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glGetAttribLocation(JNIEnv *env, jclass cls, jint p0, jstring p1) {
    typedef unsigned int (*GLFN)(int p0, const char* p1);
    GLFN fn = (GLFN)gles_proc("glGetAttribLocation");
    const char *cstr_p1 = p1 ? (*env)->GetStringUTFChars(env,p1,NULL) : NULL;
    jint _r = fn ? (jint)fn(p0, cstr_p1) : 0;
    if (p1 && cstr_p1) (*env)->ReleaseStringUTFChars(env,p1,cstr_p1);
    return _r;
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glGetError(JNIEnv *env, jclass cls) {
    typedef unsigned int (*GLFN)(void);
    GLFN fn = (GLFN)gles_proc("glGetError");
    jint _r = fn ? (jint)fn() : 0;
    return _r;
}

JNIEXPORT jobject JNICALL Java_android_opengl_GLES20_glGetProgramInfoLog(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glGetProgramInfoLog");
    char _buf[8192]; _buf[0]=0; int _len=0;
    typedef void (*GLIL)(int,int,int*,char*);
    if (fn) ((GLIL)fn)(p0, (int)sizeof(_buf), &_len, _buf);
    jstring _r = (*env)->NewStringUTF(env, _buf);
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGetProgramiv(JNIEnv *env, jclass cls, jint p0, jint p1, jintArray p2, jint p3) {
    typedef void (*GLFN)(int,int,int*);
    GLFN fn = (GLFN)gles_proc("glGetProgramiv");
    int *arr_p2 = p2 ? (int*)(*env)->GetIntArrayElements(env,p2,NULL) : NULL;
    if (fn) fn(p0, p1, arr_p2 ? &arr_p2[p3] : NULL);
    if (p2 && arr_p2) (*env)->ReleaseIntArrayElements(env,p2,(jint*)arr_p2,0);
}

JNIEXPORT jobject JNICALL Java_android_opengl_GLES20_glGetShaderInfoLog(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glGetShaderInfoLog");
    char _buf[8192]; _buf[0]=0; int _len=0;
    typedef void (*GLIL)(int,int,int*,char*);
    if (fn) ((GLIL)fn)(p0, (int)sizeof(_buf), &_len, _buf);
    jstring _r = (*env)->NewStringUTF(env, _buf);
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGetShaderiv(JNIEnv *env, jclass cls, jint p0, jint p1, jintArray p2, jint p3) {
    typedef void (*GLFN)(int,int,int*);
    GLFN fn = (GLFN)gles_proc("glGetShaderiv");
    int *arr_p2 = p2 ? (int*)(*env)->GetIntArrayElements(env,p2,NULL) : NULL;
    if (fn) fn(p0, p1, arr_p2 ? &arr_p2[p3] : NULL);
    if (p2 && arr_p2) (*env)->ReleaseIntArrayElements(env,p2,(jint*)arr_p2,0);
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES20_glGetUniformLocation(JNIEnv *env, jclass cls, jint p0, jstring p1) {
    typedef unsigned int (*GLFN)(int p0, const char* p1);
    GLFN fn = (GLFN)gles_proc("glGetUniformLocation");
    const char *cstr_p1 = p1 ? (*env)->GetStringUTFChars(env,p1,NULL) : NULL;
    jint _r = fn ? (jint)fn(p0, cstr_p1) : 0;
    if (p1 && cstr_p1) (*env)->ReleaseStringUTFChars(env,p1,cstr_p1);
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glGetIntegerv(JNIEnv *env, jclass cls, jint p0, jintArray p1) {
    typedef void (*GLFN)(int,int*);
    GLFN fn = (GLFN)gles_proc("glGetIntegerv");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glLineWidth(JNIEnv *env, jclass cls, jfloat p0) {
    typedef void (*GLFN)(float p0);
    GLFN fn = (GLFN)gles_proc("glLineWidth");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glLinkProgram(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glLinkProgram");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glScissor(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3);
    GLFN fn = (GLFN)gles_proc("glScissor");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glShaderSource(JNIEnv *env, jclass cls, jint p0, jstring p1) {
    typedef void (*GLFN)(int,int,const char* const*,const int*);
    GLFN fn = (GLFN)gles_proc("glShaderSource");
    const char *cstr_p1 = p1 ? (*env)->GetStringUTFChars(env,p1,NULL) : NULL;
    const char *_srcs[1] = { cstr_p1 };
    int _len = cstr_p1 ? (int)strlen(cstr_p1) : 0;
    if (fn) fn(p0, 1, _srcs, &_len);
    if (p1 && cstr_p1) (*env)->ReleaseStringUTFChars(env,p1,cstr_p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glTexImage2D(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3, jint p4, jint p5, jint p6, jint p7, jobject p8) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3, int p4, int p5, int p6, int p7, void* p8);
    GLFN fn = (GLFN)gles_proc("glTexImage2D");
    void *buf_p8 = p8 ? (*env)->GetDirectBufferAddress(env,p8) : NULL;
    if (fn) fn(p0, p1, p2, p3, p4, p5, p6, p7, buf_p8);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glTexParameterf(JNIEnv *env, jclass cls, jint p0, jint p1, jfloat p2) {
    typedef void (*GLFN)(int p0, int p1, float p2);
    GLFN fn = (GLFN)gles_proc("glTexParameterf");
    if (fn) fn(p0, p1, p2);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glTexParameteri(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2) {
    typedef void (*GLFN)(int p0, int p1, int p2);
    GLFN fn = (GLFN)gles_proc("glTexParameteri");
    if (fn) fn(p0, p1, p2);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniform1f(JNIEnv *env, jclass cls, jint p0, jfloat p1) {
    typedef void (*GLFN)(int p0, float p1);
    GLFN fn = (GLFN)gles_proc("glUniform1f");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniform1i(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glUniform1i");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniform2f(JNIEnv *env, jclass cls, jint p0, jfloat p1, jfloat p2) {
    typedef void (*GLFN)(int p0, float p1, float p2);
    GLFN fn = (GLFN)gles_proc("glUniform2f");
    if (fn) fn(p0, p1, p2);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniform4f(JNIEnv *env, jclass cls, jint p0, jfloat p1, jfloat p2, jfloat p3, jfloat p4) {
    typedef void (*GLFN)(int p0, float p1, float p2, float p3, float p4);
    GLFN fn = (GLFN)gles_proc("glUniform4f");
    if (fn) fn(p0, p1, p2, p3, p4);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniform4fv(JNIEnv *env, jclass cls, jint p0, jint p1, jfloatArray p2) {
    typedef void (*GLFN)(int p0, int p1, float* p2);
    GLFN fn = (GLFN)gles_proc("glUniform4fv");
    float *arr_p2 = p2 ? (float*)(*env)->GetFloatArrayElements(env,p2,NULL) : NULL;
    if (fn) fn(p0, p1, arr_p2);
    if (p2 && arr_p2) (*env)->ReleaseFloatArrayElements(env,p2,(jfloat*)arr_p2,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUniformMatrix4fv(JNIEnv *env, jclass cls, jint p0, jint p1, jboolean p2, jfloatArray p3, jint p4) {
    typedef void (*GLFN)(int,int,unsigned char,const float*);
    GLFN fn = (GLFN)gles_proc("glUniformMatrix4fv");
    float *arr_p3 = p3 ? (float*)(*env)->GetFloatArrayElements(env,p3,NULL) : NULL;
    if (fn) fn(p0, p1, (unsigned char)p2, arr_p3 ? &arr_p3[p4] : NULL);
    if (p3 && arr_p3) (*env)->ReleaseFloatArrayElements(env,p3,(jfloat*)arr_p3,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glUseProgram(JNIEnv *env, jclass cls, jint p0) {
    typedef void (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glUseProgram");
    if (fn) fn(p0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glVertexAttribPointer(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jboolean p3, jint p4, jobject p5) {
    typedef void (*GLFN)(int p0, int p1, int p2, unsigned char p3, int p4, void* p5);
    GLFN fn = (GLFN)gles_proc("glVertexAttribPointer");
    void *buf_p5 = p5 ? (*env)->GetDirectBufferAddress(env,p5) : NULL;
    if (fn) fn(p0, p1, p2, (p3?1:0), p4, buf_p5);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glViewport(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3);
    GLFN fn = (GLFN)gles_proc("glViewport");
    if (fn) fn(p0, p1, p2, p3);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glPixelStorei(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glPixelStorei");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glFinish(JNIEnv *env, jclass cls) {
    typedef void (*GLFN)(void);
    GLFN fn = (GLFN)gles_proc("glFinish");
    if (fn) fn();
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glTexSubImage2D(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3, jint p4, jint p5, jint p6, jint p7, jobject p8) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3, int p4, int p5, int p6, int p7, void* p8);
    GLFN fn = (GLFN)gles_proc("glTexSubImage2D");
    void *buf_p8 = p8 ? (*env)->GetDirectBufferAddress(env,p8) : NULL;
    if (fn) fn(p0, p1, p2, p3, p4, p5, p6, p7, buf_p8);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glReadPixels(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3, jint p4, jint p5, jobject p6) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3, int p4, int p5, void* p6);
    GLFN fn = (GLFN)gles_proc("glReadPixels");
    void *buf_p6 = p6 ? (*env)->GetDirectBufferAddress(env,p6) : NULL;
    if (fn) fn(p0, p1, p2, p3, p4, p5, buf_p6);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES20_glFlush(JNIEnv *env, jclass cls) {
    typedef void (*GLFN)(void);
    GLFN fn = (GLFN)gles_proc("glFlush");
    if (fn) fn();
}

JNIEXPORT void JNICALL Java_android_opengl_GLES11Ext_glGenFramebuffersOES(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glGenFramebuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES11Ext_glBindFramebufferOES(JNIEnv *env, jclass cls, jint p0, jint p1) {
    typedef void (*GLFN)(int p0, int p1);
    GLFN fn = (GLFN)gles_proc("glBindFramebuffer");
    if (fn) fn(p0, p1);
}

JNIEXPORT void JNICALL Java_android_opengl_GLES11Ext_glFramebufferTexture2DOES(JNIEnv *env, jclass cls, jint p0, jint p1, jint p2, jint p3, jint p4) {
    typedef void (*GLFN)(int p0, int p1, int p2, int p3, int p4);
    GLFN fn = (GLFN)gles_proc("glFramebufferTexture2D");
    if (fn) fn(p0, p1, p2, p3, p4);
}

JNIEXPORT jint JNICALL Java_android_opengl_GLES11Ext_glCheckFramebufferStatusOES(JNIEnv *env, jclass cls, jint p0) {
    typedef unsigned int (*GLFN)(int p0);
    GLFN fn = (GLFN)gles_proc("glCheckFramebufferStatus");
    jint _r = fn ? (jint)fn(p0) : 0;
    return _r;
}

JNIEXPORT void JNICALL Java_android_opengl_GLES11Ext_glDeleteFramebuffersOES(JNIEnv *env, jclass cls, jint p0, jintArray p1, jint p2) {
    typedef void (*GLFN)(int p0, int* p1, int p2);
    GLFN fn = (GLFN)gles_proc("glDeleteFramebuffers");
    int *arr_p1 = p1 ? (int*)(*env)->GetIntArrayElements(env,p1,NULL) : NULL;
    if (fn) fn(p0, arr_p1, p2);
    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);
}
