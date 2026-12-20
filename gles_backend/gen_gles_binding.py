#!/usr/bin/env python3
# 生成 android.opengl.GLES20/GLES11Ext 的 Java(shim) + C(JNI) 绑定。
# 每个 native 方法经 dlsym(RTLD_DEFAULT) 打到真 Mali 驱动（libmali 由 of_game_init_gl_headless 以 RTLD_GLOBAL 加载）。
import os

OUT_JAVA = "gles/shim/java/android/opengl"
OUT_C = "gles/native"

# (java名, jni签名, 形参 [(jtype, ctype, cname)...], 返回类型)
# jtype: I=int F=float Z=bool B=buffer(直接/数组) S=String A=IntArray FA=FloatArray
V="V"; I="I"; F="F"; Z="Z"; B="B"; S="S"; IA="[I"; FA="[F"
methods = [
 ("glActiveTexture", f"({I}){V}", [("I","jint","p0")], V),
 ("glAttachShader", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glBindAttribLocation", f"({I}{I}{S}){V}", [("I","jint","p0"),("I","jint","p1"),("S","jstring","p2")], V),
 ("glBindBuffer", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glBindFramebuffer", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glBindTexture", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glBlendColor", f"({F}{F}{F}{F}){V}", [("F","jfloat","p0"),("F","jfloat","p1"),("F","jfloat","p2"),("F","jfloat","p3")], V),
 ("glBlendFunc", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glBlendFuncSeparate", f"({I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3")], V),
 ("glBufferData", f"({I}{I}{B}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("B","jobject","p2"),("I","jint","p3")], V),
 ("glCheckFramebufferStatus", f"({I}){I}", [("I","jint","p0")], I),
 ("glClear", f"({I}){V}", [("I","jint","p0")], V),
 ("glClearColor", f"({F}{F}{F}{F}){V}", [("F","jfloat","p0"),("F","jfloat","p1"),("F","jfloat","p2"),("F","jfloat","p3")], V),
 ("glCompileShader", f"({I}){V}", [("I","jint","p0")], V),
 ("glCreateProgram", f"(){I}", [], I),
 ("glCreateShader", f"({I}){I}", [("I","jint","p0")], I),
 ("glDeleteBuffers", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glDeleteFramebuffers", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glDeleteProgram", f"({I}){V}", [("I","jint","p0")], V),
 ("glDeleteShader", f"({I}){V}", [("I","jint","p0")], V),
 ("glDeleteTextures", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glDisable", f"({I}){V}", [("I","jint","p0")], V),
 ("glDisableVertexAttribArray", f"({I}){V}", [("I","jint","p0")], V),
 ("glDrawArrays", f"({I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2")], V),
 ("glDrawElements", f"({I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3")], V),
 ("glDrawElementsB", f"({I}{I}{I}{B}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("B","jobject","p3")], V),
 ("glEnable", f"({I}){V}", [("I","jint","p0")], V),
 ("glEnableVertexAttribArray", f"({I}){V}", [("I","jint","p0")], V),
 ("glFramebufferTexture2D", f"({I}{I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3"),("I","jint","p4")], V),
 ("glGenBuffers", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glGenFramebuffers", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glGenTextures", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V),
 ("glGetAttribLocation", f"({I}{S}){I}", [("I","jint","p0"),("S","jstring","p1")], I),
 ("glGetError", f"(){I}", [], I),
 ("glGetProgramInfoLog", f"({I}){S}", [("I","jint","p0")], S),
 ("glGetProgramiv", f"({I}{I}{IA}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("IA","jintArray","p2"),("I","jint","p3")], V),
 ("glGetShaderInfoLog", f"({I}){S}", [("I","jint","p0")], S),
 ("glGetShaderiv", f"({I}{I}{IA}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("IA","jintArray","p2"),("I","jint","p3")], V),
 ("glGetUniformLocation", f"({I}{S}){I}", [("I","jint","p0"),("S","jstring","p1")], I),
 ("glGetIntegerv", f"({I}{IA}){V}", [("I","jint","p0"),("IA","jintArray","p1")], V),
 ("glLineWidth", f"({F}){V}", [("F","jfloat","p0")], V),
 ("glLinkProgram", f"({I}){V}", [("I","jint","p0")], V),
 ("glScissor", f"({I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3")], V),
 ("glShaderSource", f"({I}{S}){V}", [("I","jint","p0"),("S","jstring","p1")], V),
 ("glTexImage2D", f"({I}{I}{I}{I}{I}{I}{I}{I}{B}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3"),("I","jint","p4"),("I","jint","p5"),("I","jint","p6"),("I","jint","p7"),("B","jobject","p8")], V),
 ("glTexParameterf", f"({I}{I}{F}){V}", [("I","jint","p0"),("I","jint","p1"),("F","jfloat","p2")], V),
 ("glTexParameteri", f"({I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2")], V),
 ("glUniform1f", f"({I}{F}){V}", [("I","jint","p0"),("F","jfloat","p1")], V),
 ("glUniform1i", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glUniform2f", f"({I}{F}{F}){V}", [("I","jint","p0"),("F","jfloat","p1"),("F","jfloat","p2")], V),
 ("glUniform4f", f"({I}{F}{F}{F}{F}){V}", [("I","jint","p0"),("F","jfloat","p1"),("F","jfloat","p2"),("F","jfloat","p3"),("F","jfloat","p4")], V),
 ("glUniform4fv", f"({I}{I}{FA}){V}", [("I","jint","p0"),("I","jint","p1"),("FA","jfloatArray","p2")], V),
 ("glUniformMatrix4fv", f"({I}{I}{Z}{FA}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("Z","jboolean","p2"),("FA","jfloatArray","p3"),("I","jint","p4")], V),
 ("glUseProgram", f"({I}){V}", [("I","jint","p0")], V),
 ("glVertexAttribPointer", f"({I}{I}{I}{Z}{I}{B}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("Z","jboolean","p3"),("I","jint","p4"),("B","jobject","p5")], V),
 ("glViewport", f"({I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3")], V),
 ("glPixelStorei", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V),
 ("glFinish", f"(){V}", [], V),
 ("glTexSubImage2D", f"({I}{I}{I}{I}{I}{I}{I}{I}{B}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3"),("I","jint","p4"),("I","jint","p5"),("I","jint","p6"),("I","jint","p7"),("B","jobject","p8")], V),
 ("glReadPixels", f"({I}{I}{I}{I}{I}{I}{B}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3"),("I","jint","p4"),("I","jint","p5"),("B","jobject","p6")], V),
 ("glFlush", f"(){V}", [], V),
]
# GLES11Ext (FBO OES) — 映射到核心 FBO 同名函数
ext_methods = [
 ("glGenFramebuffersOES", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V, "glGenFramebuffers"),
 ("glBindFramebufferOES", f"({I}{I}){V}", [("I","jint","p0"),("I","jint","p1")], V, "glBindFramebuffer"),
 ("glFramebufferTexture2DOES", f"({I}{I}{I}{I}{I}){V}", [("I","jint","p0"),("I","jint","p1"),("I","jint","p2"),("I","jint","p3"),("I","jint","p4")], V, "glFramebufferTexture2D"),
 ("glCheckFramebufferStatusOES", f"({I}){I}", [("I","jint","p0")], I, "glCheckFramebufferStatus"),
 ("glDeleteFramebuffersOES", f"({I}{IA}{I}){V}", [("I","jint","p0"),("IA","jintArray","p1"),("I","jint","p2")], V, "glDeleteFramebuffers"),
]

def jtype(t):
    return {"I":"int","F":"float","Z":"boolean","B":"Buffer","S":"String","IA":"int[]","FA":"float[]"}[t]

def java_params(params, start=0):
    return ", ".join(f"{jtype(t)} p{i+start}" for i,(t,_,_) in enumerate(params))

# ---- GLES20.java ----
j = ["package android.opengl;", "", "import java.nio.Buffer;", "", "public final class GLES20 {",
     "    static {",
     '        String dir = System.getProperty("rwx.libdir", "/tmp");',
     '        System.load(dir + "/libgles_jni.so");',
     '        if (nativeInit() != 1) System.err.println("[gles] nativeInit FAILED");',
     "    }", "",
     "    public static final int GL_VERTEX_SHADER=35633, GL_FRAGMENT_SHADER=35632;",
     "    public static final int GL_COMPILE_STATUS=35713, GL_LINK_STATUS=35714;",
     "    public static final int GL_TEXTURE_2D=3553, GL_TEXTURE_MIN_FILTER=10241, GL_TEXTURE_MAG_FILTER=10240;",
     "    public static final int GL_LINEAR=9729, GL_NEAREST=9728, GL_TEXTURE_WRAP_S=10242, GL_TEXTURE_WRAP_T=10243;",
     "    public static final int GL_CLAMP_TO_EDGE=33071, GL_UNPACK_ALIGNMENT=3317;",
     "    public static final int GL_RGBA=6408, GL_UNSIGNED_BYTE=5121, GL_BLEND=3042;",
     "    public static final int GL_SRC_ALPHA=770, GL_ONE_MINUS_SRC_ALPHA=771, GL_ONE=1, GL_ZERO=0;",
     "    public static final int GL_COLOR_BUFFER_BIT=16384, GL_TRIANGLE_STRIP=5, GL_TRIANGLES=4;",
     "    public static final int GL_ARRAY_BUFFER=34962, GL_STATIC_DRAW=35044, GL_DYNAMIC_DRAW=35048, GL_FLOAT=5126;",
     "    public static final int GL_SCISSOR_TEST=3089, GL_TEXTURE0=33984, GL_MAX_TEXTURE_SIZE=3379;",
     "    public static final int GL_FRAMEBUFFER=36160, GL_COLOR_ATTACHMENT0=36064, GL_FRAMEBUFFER_COMPLETE=36053;", ""]
for name,sig,params,ret in methods:
    if name=="glDrawElementsB":
        # 重载：Buffer 版
        j.append(f"    public static native void glDrawElements({java_params(params)});")
        continue
    r = jtype(ret) if ret!="V" else "void"
    j.append(f"    public static native {r} {name}({java_params(params)});")
j.append("    public static native int nativeInit();")
j.append("    public static native boolean nativeReadPixels(long addr, int w, int h);")
j.append("}")
open(f"{OUT_JAVA}/GLES20.java","w").write("\n".join(j)+"\n")

# ---- GLES11Ext.java ----
j = ["package android.opengl;", "", "import java.nio.Buffer;", "", "public final class GLES11Ext {",
     "    static {",
     '        String dir = System.getProperty("rwx.libdir", "/tmp");',
     '        System.load(dir + "/libgles_jni.so");',
     "    }", ""]
for name,sig,params,ret,real in ext_methods:
    r = jtype(ret) if ret!="V" else "void"
    j.append(f"    public static native {r} {name}({java_params(params)});")
j.append("}")
open(f"{OUT_JAVA}/GLES11Ext.java","w").write("\n".join(j)+"\n")
print("generated Java shims")

# ---- JNI C 实现 ----
# 关键：AAPCS64 上 float 必须走 v 寄存器，函数指针 typedef 必须与真实 GL 原型一致。
def cparam_decl(t, cn):
    return {"I":f"int {cn}", "F":f"float {cn}", "Z":f"unsigned char {cn}",
            "S":f"const char* {cn}", "B":f"void* {cn}", "IA":f"int* {cn}", "FA":f"float* {cn}"}[t]

def cval(t, cn):
    return {"I":cn,"F":cn,"Z":f"({cn}?1:0)","S":f"cstr_{cn}","B":f"buf_{cn}",
            "IA":f"arr_{cn}","FA":f"arr_{cn}"}[t]

def gen_func(clsname, name, params, ret, real=None):
    proc = real or name
    # 精确 GL 原型
    gl_args = ", ".join(cparam_decl(t, cn) for t,ct,cn in params) or "void"
    gl_ret  = "unsigned int" if ret==I else "void"
    jret    = "jint" if ret==I else "jobject" if ret==S else "void"
    jargs = ", ".join(["JNIEnv *env", "jclass cls"] + [f"{ct} {cn}" for t,ct,cn in params])
    L = [f"JNIEXPORT {jret} JNICALL Java_android_opengl_{clsname}_{name}({jargs}) {{",
         f"    typedef {gl_ret} (*GLFN)({gl_args});",
         f"    GLFN fn = (GLFN)gles_proc(\"{proc}\");"]
    for t,ct,cn in params:
        if t=="S":
            L += [f"    const char *cstr_{cn} = {cn} ? (*env)->GetStringUTFChars(env,{cn},NULL) : NULL;"]
        elif t=="B":
            L += [f"    void *buf_{cn} = {cn} ? (*env)->GetDirectBufferAddress(env,{cn}) : NULL;"]
        elif t=="IA":
            L += [f"    int *arr_{cn} = {cn} ? (int*)(*env)->GetIntArrayElements(env,{cn},NULL) : NULL;"]
        elif t=="FA":
            L += [f"    float *arr_{cn} = {cn} ? (float*)(*env)->GetFloatArrayElements(env,{cn},NULL) : NULL;"]
    call = ", ".join(cval(t,cn) for t,ct,cn in params)
    # iv 系列：Java shim 多一个数组 offset 参数，真实 GL 只有 3 参，用 &arr[offset]
    if name in ("glGetShaderiv","glGetProgramiv"):
        L = [x.replace(f"typedef {gl_ret} (*GLFN)({gl_args});", "typedef void (*GLFN)(int,int,int*);") for x in L]
        L = [x.replace(f'GLFN fn = (GLFN)gles_proc("{proc}");', f'GLFN fn = (GLFN)gles_proc("{proc}");') for x in L]
        L.append(f"    if (fn) fn(p0, p1, arr_p2 ? &arr_p2[p3] : NULL);")
        L.append("    if (p2 && arr_p2) (*env)->ReleaseIntArrayElements(env,p2,(jint*)arr_p2,0);")
        L.append("}")
        return "\n".join(L)
    # glShaderSource：真实签名 (shader, count=1, const char** strings, const int* length)
    if name == "glShaderSource":
        L = [x.replace(f"typedef {gl_ret} (*GLFN)({gl_args});", "typedef void (*GLFN)(int,int,const char* const*,const int*);") for x in L]
        L.append('    const char *_srcs[1] = { cstr_p1 };')
        L.append('    int _len = cstr_p1 ? (int)strlen(cstr_p1) : 0;')
        L.append('    if (fn) fn(p0, 1, _srcs, &_len);')
        L.append('    if (p1 && cstr_p1) (*env)->ReleaseStringUTFChars(env,p1,cstr_p1);')
        L.append('}')
        return "\n".join(L)
    # uniformMatrix4fv：Java shim 多一个 offset，真实 GL 4 参，用 &arr[offset]
    if name == "glUniformMatrix4fv":
        L = [x.replace(f"typedef {gl_ret} (*GLFN)({gl_args});", "typedef void (*GLFN)(int,int,unsigned char,const float*);") for x in L]
        L.append("    if (fn) fn(p0, p1, (unsigned char)p2, arr_p3 ? &arr_p3[p4] : NULL);")
        L.append("    if (p3 && arr_p3) (*env)->ReleaseFloatArrayElements(env,p3,(jfloat*)arr_p3,0);")
        L.append("}")
        return "\n".join(L)
    # getIntegerv：Java shim (int, int[])，真实 GL (int, int*)
    if name == "glGetIntegerv":
        L = [x.replace(f"typedef {gl_ret} (*GLFN)({gl_args});", "typedef void (*GLFN)(int,int*);") for x in L]
        L.append("    if (fn) fn(p0, arr_p1);")
        L.append("    if (p1 && arr_p1) (*env)->ReleaseIntArrayElements(env,p1,(jint*)arr_p1,0);")
        L.append("}")
        return "\n".join(L)
    # 特殊：infoLog 返回 String
    if name in ("glGetShaderInfoLog","glGetProgramInfoLog"):
        L += ["    char _buf[8192]; _buf[0]=0; int _len=0;",
              f"    typedef void (*GLIL)(int,int,int*,char*);",
              f"    if (fn) ((GLIL)fn)({cval(params[0][0],params[0][2])}, (int)sizeof(_buf), &_len, _buf);",
              "    jstring _r = (*env)->NewStringUTF(env, _buf);"]
    else:
        if ret==I: L.append(f"    jint _r = fn ? (jint)fn({call}) : 0;")
        elif ret==V: L.append(f"    if (fn) fn({call});")
    for t,ct,cn in params:
        if t=="S": L.append(f"    if ({cn} && cstr_{cn}) (*env)->ReleaseStringUTFChars(env,{cn},cstr_{cn});")
        elif t=="IA": L.append(f"    if ({cn} && arr_{cn}) (*env)->ReleaseIntArrayElements(env,{cn},(jint*)arr_{cn},0);")
        elif t=="FA": L.append(f"    if ({cn} && arr_{cn}) (*env)->ReleaseFloatArrayElements(env,{cn},(jfloat*)arr_{cn},0);")
    if ret==I or ret==S or name in ("glGetShaderInfoLog","glGetProgramInfoLog"): L.append("    return _r;")
    L.append("}")
    return "\n".join(L)

c = ['#include <jni.h>', '#include <dlfcn.h>', '#include <stdint.h>', '#include <stdio.h>', '#include <string.h>', '',
     '/* RWX GLES20 JNI：打到真 Mali。函数指针 typedef 精确匹配 AAPCS64：float 走 v 寄存器。 */',
     'static void *g_mali = NULL;',
     'static void *gles_proc(const char *name) {',
     '    void *p = dlsym(RTLD_DEFAULT, name);',
     '    if (p) return p;',
     '    if (!g_mali) g_mali = dlopen("libmali.so.1", RTLD_NOW | RTLD_GLOBAL);',
     '    return g_mali ? dlsym(g_mali, name) : NULL;',
     '}', '',
     '/* 自建 ES3 surfaceless 上下文（SDK 的 ES2 上下文不支持核心 FBO）。返回 1=成功。 */',
     'JNIEXPORT jint JNICALL Java_android_opengl_GLES20_nativeInit(JNIEnv *env, jclass cls) {',
     '    static int inited = 0;',
     '    if (inited) return 1;',
     '    if (!g_mali) g_mali = dlopen("libmali.so.1", RTLD_NOW | RTLD_GLOBAL);',
     '    if (!g_mali) g_mali = dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libmali.so.1", RTLD_NOW | RTLD_GLOBAL);',
     '    void *ed = dlopen("libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);',
     '    if (!ed) ed = dlopen("/userdisk/openfalcon/current/gpu-runtime/mali/lib/libEGL.so.1", RTLD_NOW | RTLD_GLOBAL);',
     '    if (!ed || !g_mali) { fprintf(stderr,"[gles] dlopen EGL/mali failed\\n"); return 0; }',
     '    void *(*eglGetDisplay)(void*) = (void*(*)(void*))dlsym(ed,"eglGetDisplay");',
     '    unsigned (*eglInitialize)(void*,int*,int*) = (unsigned(*)(void*,int*,int*))dlsym(ed,"eglInitialize");',
     '    unsigned (*eglChooseConfig)(void*,const int*,void**,int,int*) = (unsigned(*)(void*,const int*,void**,int,int*))dlsym(ed,"eglChooseConfig");',
     '    void *(*eglCreateContext)(void*,void*,void*,const int*) = (void*(*)(void*,void*,void*,const int*))dlsym(ed,"eglCreateContext");',
     '    unsigned (*eglMakeCurrent)(void*,void*,void*,void*) = (unsigned(*)(void*,void*,void*,void*))dlsym(ed,"eglMakeCurrent");',
     '    void *(*eglBindAPI)(unsigned) = (void*(*)(unsigned))dlsym(ed,"eglBindAPI");',
     '    if (eglBindAPI) eglBindAPI(0x30A0u);',
     '    void *dpy = eglGetDisplay(NULL); int ma,mi;',
     '    if (!dpy || eglInitialize(dpy,&ma,&mi)!=1u) { fprintf(stderr,"[gles] eglInit failed\\n"); return 0; }',
     '    int attr[]={0x3040,0x0004,0x3024,8,0x3023,8,0x3022,8,0x3021,8,0x3038};',
     '    void *cfg=NULL; int nc=0;',
     '    eglChooseConfig(dpy,attr,&cfg,1,&nc);',
     '    if (!cfg) { fprintf(stderr,"[gles] no ES3 config\\n"); return 0; }',
     '    int cattr[]={0x3098,3,0x3038};',
     '    void *ctx=eglCreateContext(dpy,cfg,NULL,cattr);',
     '    if (!ctx || eglMakeCurrent(dpy,NULL,NULL,ctx)!=1u) { fprintf(stderr,"[gles] ctx/makecurrent failed\\n"); return 0; }',
     '    inited=1;',
     '    fprintf(stderr,"[gles] ES3 surfaceless context ready\\n");',
     '    return 1;',
     '}', '',
     '/* 把 FBO 内容读回裸地址（SHM）。 */',
     'JNIEXPORT jboolean JNICALL Java_android_opengl_GLES20_nativeReadPixels(JNIEnv *env, jclass cls, jlong addr, jint w, jint h) {',
     '    if (!addr) return 0;',
     '    typedef void (*GLRP)(int,int,int,int,unsigned int,unsigned int,void*);',
     '    GLRP fn=(GLRP)gles_proc("glReadPixels");',
     '    if (!fn) return 0;',
     '    fn(0,0,w,h,0x1908u,0x1401u,(void*)(intptr_t)addr);',
     '    /* GLES 读回是 RGBA，SHM 期望 BGRA：原地交换 R/B */',
     '    unsigned char *p = (unsigned char*)(intptr_t)addr;',
     '    for (int i = 0; i < w*h; ++i) { unsigned char t = p[i*4]; p[i*4] = p[i*4+2]; p[i*4+2] = t; }',
     '    return 1;',
     '}', '']
for name,sig,params,ret in methods:
    if name=="glDrawElementsB": continue  # 与 glDrawElements 重载，Java 侧已合并
    c.append(gen_func("GLES20", name, params, ret))
for name,sig,params,ret,real in ext_methods:
    c.append(gen_func("GLES11Ext", name, params, ret, real))
open(f"{OUT_C}/gles_jni.c","w").write("\n\n".join(c)+"\n")
print("generated JNI C with exact prototypes")
