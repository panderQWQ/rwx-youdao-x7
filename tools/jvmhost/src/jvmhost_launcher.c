// RWX-pen 伪桌面 JVM 主机：在 OpenFalcon native-game-v1 里内嵌一个 JVM，
// 把 960x266 的软件帧缓冲和触摸事件交给 Java 侧（伪桌面 / 应用）。
/* glibc 2.38 把 strtol 重定向到 __isoc23_strtol；笔上的 glibc 是 2.36，没有这个符号。
   这里在 include 之前把 strtol 直接定义成我们自己的实现（SDK 头里的唯一调用点）。 */
#define strtol rwx_strtol
static long rwx_strtol(const char *nptr, char **endptr, int base) {
    long v = 0; int neg = 0;
    while (*nptr == ' ' || *nptr == '\t' || *nptr == '\n') nptr++;
    if (*nptr == '-') { neg = 1; nptr++; } else if (*nptr == '+') nptr++;
    for (;;) {
        int c = (unsigned char)*nptr, d;
        if (c >= '0' && c <= '9') d = c - '0';
        else if (c >= 'a' && c <= 'z') d = c - 'a' + 10;
        else if (c >= 'A' && c <= 'Z') d = c - 'A' + 10;
        else break;
        if (d >= base) break;
        v = v * base + d; nptr++;
    }
    if (endptr) *endptr = (char *)nptr;
    return neg ? -v : v;
}
#include "openfalcon_game.h"

#include <dlfcn.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include <sys/stat.h>
#include <dirent.h>

#include "jni.h"
#include "launcher_boot.h"

typedef jint(JNICALL *CreateJavaVM_t)(JavaVM **, void **, void *);

static JavaVM *g_vm = NULL;
static JNIEnv *g_env = NULL;
static char g_appDir[512] = "";
static int g_gpuReady = 0;
static jclass g_cls = NULL;
static jmethodID g_init = NULL, g_render = NULL, g_touch = NULL, g_key = NULL;

static int64_t nowNs(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (int64_t)ts.tv_sec * 1000000000LL + ts.tv_nsec;
}

static void log_err(const char *what) {
    if (!g_env) { fprintf(stderr, "[jvmhost] %s (no env)\n", what); return; }
    if ((*g_env)->ExceptionCheck(g_env)) {
        (*g_env)->ExceptionDescribe(g_env);
        (*g_env)->ExceptionClear(g_env);
    }
    fprintf(stderr, "[jvmhost] %s\n", what);
}

static int start_jvm(const char *javaHome, const char *classPath) {
    char jvmPath[512];
    snprintf(jvmPath, sizeof(jvmPath), "%s/lib/server/libjvm.so", javaHome);
    void *h = dlopen(jvmPath, RTLD_NOW | RTLD_GLOBAL);
    if (!h) {
        fprintf(stderr, "[jvmhost] dlopen %s failed: %s\n", jvmPath, dlerror());
        return 0;
    }
    CreateJavaVM_t create = (CreateJavaVM_t)dlsym(h, "JNI_CreateJavaVM");
    if (!create) {
        fprintf(stderr, "[jvmhost] JNI_CreateJavaVM missing\n");
        return 0;
    }

    static char optCp[32768];
    char optHome[600], optHeadless[] = "-Djava.awt.headless=true";
    char optMem[] = "-Xmx160m", optSx[] = "-XX:+UseSerialGC";
    snprintf(optHome, sizeof(optHome), "-Djava.home=%s", javaHome);
    snprintf(optCp, sizeof(optCp), "-Djava.class.path=%s", classPath);

    static char optUserHome[700], optAssets[700], optSkiko[700], optGlesLib[700];
    snprintf(optUserHome, sizeof(optUserHome), "-Duser.home=/tmp/rwxhome");
    snprintf(optAssets, sizeof(optAssets), "-Drwx.assetsDir=%s/of_game/share/assets", g_appDir);
    snprintf(optSkiko, sizeof(optSkiko), "-Djava.io.tmpdir=/tmp/rwxtmp");
    snprintf(optGlesLib, sizeof(optGlesLib), "-Drwx.libdir=%s/of_game/share/lib", g_appDir);

    JavaVMOption options[10];
    options[0].optionString = optHome;
    options[1].optionString = optCp;
    options[2].optionString = optHeadless;
    options[3].optionString = optMem;
    options[4].optionString = optSx;
    options[5].optionString = "-Djava.library.path=/userdisk/java/libfc";
    options[6].optionString = optUserHome;
    options[7].optionString = optAssets;
    options[8].optionString = optSkiko;
    options[9].optionString = optGlesLib;

    JavaVMInitArgs args;
    memset(&args, 0, sizeof(args));
    args.version = JNI_VERSION_1_6;
    args.nOptions = 10;
    args.options = options;
    args.ignoreUnrecognized = JNI_TRUE;

    jint rc = create(&g_vm, (void **)&g_env, &args);
    if (rc != JNI_OK) {
        fprintf(stderr, "[jvmhost] JNI_CreateJavaVM failed rc=%d\n", (int)rc);
        return 0;
    }
    return 1;
}

static int bind_java(void) {
    g_cls = (*g_env)->FindClass(g_env, "ofd/Main");
    if (!g_cls) { log_err("FindClass ofd/Main"); return 0; }
    g_cls = (jclass)(*g_env)->NewGlobalRef(g_env, g_cls);
    g_init = (*g_env)->GetStaticMethodID(g_env, g_cls, "init", "(II)V");
    g_render = (*g_env)->GetStaticMethodID(g_env, g_cls, "render", "(JIIIF)V");
    g_touch = (*g_env)->GetStaticMethodID(g_env, g_cls, "touch", "(IIFF)V");
    g_key = (*g_env)->GetStaticMethodID(g_env, g_cls, "key", "(II)V");
    if (!g_init || !g_render || !g_touch) { log_err("GetStaticMethodID"); return 0; }
    return 1;
}

int main(int argc, char **argv) {

    /* OpenFalcon launches: game_arm64 --subengine --profile ... --app <id> --app-dir <dir> --page index
       jre / classes are shipped next to the binary in <app-dir>/of_game/share/ */
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--app-dir") == 0 && i + 1 < argc) {
            snprintf(g_appDir, sizeof(g_appDir), "%s", argv[i + 1]);
        }
    }
    #define appDir g_appDir
    static char homeBuf[700], cpBuf[32768];
    if (appDir[0] && access(appDir, R_OK) != 0) appDir[0] = 0;

    /* 共享启动器：设备型号日志 + 可选反馈 + 共享 JVM 检测/下载 */
    launcher_boot("8001891010070006", "RustedWarfare", appDir);
    if (!lb_ensure_jvm()) {
        lb_log("boot aborted: shared JVM unavailable");
        of_game_init();
        of_game_mark_boot_failed();
        return 1;
    }
    const char *home = launcher_jvm_home();
    const char *cp = getenv("RWX_JAVA_CP");
    if (!cp) {
        /* <share>/classes + <share>/desktop + every jar under <share>/libs */
        size_t n = 0;
        cpBuf[0] = 0;
        n += snprintf(cpBuf + n, sizeof(cpBuf) - n, "%s/of_game/share/classes:%s/of_game/share/desktop",
                      appDir, appDir);
        char libDir[700];
        snprintf(libDir, sizeof(libDir), "%s/of_game/share/libs", appDir);
        DIR *d = opendir(libDir);
        if (d) {
            struct dirent *de;
            while ((de = readdir(d)) != NULL) {
                size_t len = strlen(de->d_name);
                if (len > 4 && strcmp(de->d_name + len - 4, ".jar") == 0) {
                    n += snprintf(cpBuf + n, sizeof(cpBuf) - n, ":%s/%s", libDir, de->d_name);
                    if (n >= sizeof(cpBuf) - 16) break;
                }
            }
            closedir(d);
        }
        cp = cpBuf;
    }
    lb_log("jvm home=%s cp=%zu chars", home, strlen(cp));

    if (!of_game_init()) {
        fprintf(stderr, "[jvmhost] of_game_init failed\n");
        return 1;
    }
    of_game_set_immersive(true);
#ifdef OF_GAME_ENABLE_EGL
    /* 真正的 GPU 路径：先用 SDK 的 headless EGL 起一个 ES2 上下文（Mali-G52）。
       失败就退回原来的 raster 软渲染。 */
    /* GPU 路径目前是「能跑但更慢」（纹理和 Compose 还是 CPU raster，每帧都要上传+读回），
       所以默认走 raster；要用 GPU 就 touch /tmp/rwx_gpu。 */
    if (access("/tmp/rwx_gles", F_OK) == 0) {
        setenv("RWX_GLES", "1", 1);
        fprintf(stderr, "[jvmhost] GLES backend enabled\n");
    }
    if (access("/tmp/rwx_gpu", F_OK) != 0) {
        fprintf(stderr, "[jvmhost] raster/skia mode (touch /tmp/rwx_gles for GLES backend)\n");
    } else if (of_game_init_gl_headless(OF_GAME_GL_ES2)) {
        fprintf(stderr, "[jvmhost] headless EGL/ES2 context ready\n");
        g_gpuReady = 1;
        setenv("RWX_GPU", "1", 1);
    } else {
        fprintf(stderr, "[jvmhost] headless EGL unavailable, raster fallback\n");
    }
#endif
    of_game_set_render_size(of_game_width(), of_game_height(), false);
    int W = of_game_render_width();
    int H = of_game_render_height();
    int stride = of_game_render_stride();   /* bytes */

    /* fontconfig 是 Java2D 字体子系统运行时 dlopen 的；先 RTLD_GLOBAL 预载。
       fonts.conf 在 <app-dir>/of_game/share/fonts/，其中 <dir> 是包内绝对路径，
       这里按 app-dir 现写一份到 /tmp，保证 AMR 自包含。 */
    {
        static char fcBuf[700], fconfBuf[700];
        const char *fc = getenv("RWX_LIBFC");
        if (!fc) { snprintf(fcBuf, sizeof(fcBuf), "%s/of_game/share/lib/libfontconfig.so.1", appDir);
                   fc = (access(fcBuf, R_OK) == 0) ? fcBuf : "/userdisk/java/libfc/libfontconfig.so.1"; }
        void *fch = dlopen(fc, RTLD_NOW | RTLD_GLOBAL);
        if (!fch) fprintf(stderr, "[jvmhost] fontconfig preload failed: %s\n", dlerror());
        /* 笔上没有 X11：预载空符号桩；libGL.so.1 是我们的 shim（链 libmali 提供真 gl*，glX* 给空桩）；
           GPU 路径下 libEGL 由 of_game_init_gl_headless 从 gpu-runtime 加载真库，不再装 EGL 桩。 */
        {
            static const char *stubNames[3] = {"libX11.so.6", "libGL.so.1", (const char *)0};
            for (int i = 0; stubNames[i] != 0; ++i) {
                char sp[700];
                snprintf(sp, sizeof(sp), "%s/of_game/share/lib/%s", appDir, stubNames[i]);
                void *h2 = dlopen(sp, RTLD_NOW | RTLD_GLOBAL);
                if (!h2) fprintf(stderr, "[jvmhost] stub %s failed: %s\n", stubNames[i], dlerror());
            }
        }
        mkdir("/tmp/rwxhome", 0777);
        mkdir("/tmp/rwxtmp", 0777);
        setenv("HOME", "/tmp/rwxhome", 1);
        const char *fconf = getenv("RWX_FONTCONFIG");
        if (!fconf) {
            /* write a minimal fonts.conf with absolute <dir> into /tmp (self-contained AMR) */
            snprintf(fconfBuf, sizeof(fconfBuf), "/tmp/rwx_fonts.conf");
            FILE *fp = fopen(fconfBuf, "w");
            if (fp) {
                fprintf(fp,
                    "<?xml version=\"1.0\"?>\n"
                    "<!DOCTYPE fontconfig SYSTEM \"urn:fontconfig:fonts.dtd\">\n"
                    "<fontconfig>\n"
                    "  <dir>%s/of_game/share/fonts</dir>\n"
                    "  <cachedir>/tmp/fontcache</cachedir>\n"
                    "</fontconfig>\n", appDir);
                fclose(fp);
            }
            fconf = fconfBuf;
        }
        setenv("FONTCONFIG_FILE", fconf, 1);
        fprintf(stderr, "[jvmhost] fontconfig=%s\n", fconf);
    }
    if (!start_jvm(home, cp)) { of_game_mark_boot_failed(); return 1; }
    if (!bind_java()) { of_game_mark_boot_failed(); return 1; }

    (*g_env)->CallStaticVoidMethod(g_env, g_cls, g_init, W, H);
    if ((*g_env)->ExceptionCheck(g_env)) { log_err("init throw"); of_game_mark_boot_failed(); return 1; }

    int64_t prev = nowNs();
    int64_t fpsStart = prev;
    int frames = 0;
    while (!of_game_should_quit()) {
        OfGameEvent ev;
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_SHUTDOWN || ev.type == OF_GAME_EVENT_NAVIGATE_BACK) {
                of_game_request_exit();
                goto done;
            } else if (ev.type == OF_GAME_EVENT_TOUCH) {
                (*g_env)->CallStaticVoidMethod(g_env, g_cls, g_touch,
                                               (jint)ev.touchPhase, (jint)ev.pointerSlot,
                                               (jfloat)ev.x, (jfloat)ev.y);
            } else if (ev.type == OF_GAME_EVENT_KEY && g_key) {
                (*g_env)->CallStaticVoidMethod(g_env, g_cls, g_key,
                                               (jint)(ev.keyDown ? 1 : 0), (jint)ev.keyCode);
            }
            if ((*g_env)->ExceptionCheck(g_env)) { log_err("event throw"); (*g_env)->ExceptionClear(g_env); }
        }

        int64_t cur = nowNs();
        float dt = (float)(cur - prev) / 1e9f;
        prev = cur;
        if (dt > 0.1f) dt = 0.1f;

        uint32_t *fb = of_game_backbuffer_argb32();
        if (fb) {
            (*g_env)->CallStaticVoidMethod(g_env, g_cls, g_render,
                                           (jlong)(uintptr_t)fb, (jint)W, (jint)H, (jint)stride, (jfloat)dt);
            if ((*g_env)->ExceptionCheck(g_env)) { log_err("render throw"); (*g_env)->ExceptionClear(g_env); }
            of_game_present_software();
            ++frames;
        }
        /* 每 120 帧打一次实测帧率，方便在设备上看性能 */
        if (frames % 120 == 0) {
            int64_t now = nowNs();
            double sec = (double)(now - fpsStart) / 1e9;
            if (sec > 0.5) {
                fprintf(stderr, "[jvmhost] fps=%.1f (%.1f ms/frame)\n", 120.0 / sec, sec * 1000.0 / 120.0);
                fpsStart = now;
            }
        }
        /* 自适应补睡：把一帧控制在 60Hz 的预算内。渲染本身慢了就不睡（不拖更慢），
           快了只补足剩余时间；原来固定 usleep(16ms) 会把 24ms 的帧再推到 40ms。 */
        {
            int64_t spent = nowNs() - cur;
            int64_t budget = 16600000LL - spent;
            if (budget > 1000000LL) usleep((useconds_t)(budget / 1000));
        }
    }
done:
    fprintf(stderr, "[jvmhost] exit after %d frames\n", frames);
    of_game_shutdown();
    return 0;
}
