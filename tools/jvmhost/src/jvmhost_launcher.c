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
#include "launcher_ui.h"
#include "launcher_supervise.h"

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
    static char optSkikoLib[800], optSkikoData[800];
    snprintf(optUserHome, sizeof(optUserHome), "-Duser.home=/userdisk/rwxhome");
    snprintf(optAssets, sizeof(optAssets), "-Drwx.assetsDir=%s/of_game/share/assets", g_appDir);
    snprintf(optSkiko, sizeof(optSkiko), "-Djava.io.tmpdir=/tmp/rwxtmp");
    snprintf(optGlesLib, sizeof(optGlesLib), "-Drwx.libdir=%s/of_game/share/lib", g_appDir);
    /* arm32 (CVI/CV1826)：libskiko-linux-arm32.so 放在 share/lib，直接指定目录让 skiko 从这加载 */
    snprintf(optSkikoLib, sizeof(optSkikoLib), "-Dskiko.library.path=%s/of_game/share/lib", g_appDir);
    snprintf(optSkikoData, sizeof(optSkikoData), "-Dskiko.data.path=/tmp/rwxtmp/skiko");

    JavaVMOption options[12];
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
    options[10].optionString = optSkikoLib;
    options[11].optionString = optSkikoData;

    JavaVMInitArgs args;
    memset(&args, 0, sizeof(args));
    args.version = JNI_VERSION_1_6;
    args.nOptions = 12;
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

/* 子进程里跑的：建 classpath -> 起 JVM -> 绑定 Java -> init -> 渲染循环。
   返回 0 = 正常结束。任何失败返回非 0，父进程会显示重试页。 */
static int rwx_job(void)
{
    const char *appDir = g_appDir;
    static char cpBuf[32768];
    const char *home = launcher_jvm_home();
    const char *cp = getenv("RWX_JAVA_CP");
    if (!cp) {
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

#ifdef OF_GAME_ENABLE_EGL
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
    int W = of_game_render_width();
    int H = of_game_render_height();
    int stride = of_game_render_stride();

    /* fontconfig / X11 / GL 桩预载 */
    {
        static char fcBuf[700], fconfBuf[700];
        const char *fc = getenv("RWX_LIBFC");
        if (!fc) { snprintf(fcBuf, sizeof(fcBuf), "%s/of_game/share/lib/libfontconfig.so.1", appDir);
                   fc = (access(fcBuf, R_OK) == 0) ? fcBuf : "/userdisk/java/libfc/libfontconfig.so.1"; }
        void *fch = dlopen(fc, RTLD_NOW | RTLD_GLOBAL);
        if (!fch) fprintf(stderr, "[jvmhost] fontconfig preload failed: %s\n", dlerror());
        {
            static const char *stubNames[3] = {"libX11.so.6", "libGL.so.1", (const char *)0};
            for (int i = 0; stubNames[i] != 0; ++i) {
                char sp[700];
                snprintf(sp, sizeof(sp), "%s/of_game/share/lib/%s", appDir, stubNames[i]);
                void *h2 = dlopen(sp, RTLD_NOW | RTLD_GLOBAL);
                if (!h2) fprintf(stderr, "[jvmhost] stub %s failed: %s\n", stubNames[i], dlerror());
            }
        }
        /* 数据持久化：RWX 的存档/模组/设置都放在 user.home 下（XDG_DATA_HOME 未设时走
           $HOME/.local/share/rwx）。/tmp 是 tmpfs，重启即丢，所以把 home 放到 /userdisk。
           首次切换到新目录时，把 /tmp/rwxhome 里已有的数据搬过去（兼容老版本留下的）。 */
        mkdir("/userdisk", 0777);
        mkdir("/userdisk/rwxhome", 0777);
        mkdir("/userdisk/rwxhome/.local", 0777);
        mkdir("/userdisk/rwxhome/.local/share", 0777);
        chmod("/userdisk/rwxhome", 0777);
        if (access("/userdisk/rwxhome/.local/share/rwx", F_OK) != 0 && access("/tmp/rwxhome", F_OK) == 0) {
            if (system("cp -a /tmp/rwxhome/. /userdisk/rwxhome/ 2>/dev/null") != 0)
                fprintf(stderr, "[jvmhost] migrate /tmp/rwxhome -> /userdisk/rwxhome failed\n");
            else
                fprintf(stderr, "[jvmhost] migrated /tmp/rwxhome -> /userdisk/rwxhome\n");
        }
        mkdir("/tmp/rwxtmp", 0777);
        setenv("HOME", "/userdisk/rwxhome", 1);
        setenv("XDG_DATA_HOME", "/userdisk/rwxhome/.local/share", 1);
        const char *fconf = getenv("RWX_FONTCONFIG");
        if (!fconf) {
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

    lb_screen_stage(3, 0, 0);
    if (!start_jvm(home, cp)) { of_game_mark_boot_failed(); return 1; }
    if (!bind_java()) { of_game_mark_boot_failed(); return 1; }

    (*g_env)->CallStaticVoidMethod(g_env, g_cls, g_init, W, H);
    if ((*g_env)->ExceptionCheck(g_env)) { log_err("init throw"); of_game_mark_boot_failed(); return 1; }

    int64_t prev = nowNs();
    int64_t fpsStart = prev;
    int frames = 0;
    while (!of_game_should_quit()) {
        {   /* Java 侧点输入法按钮 → 写 /tmp/pen_ime_req，这里调起宿主系统输入法 */
            FILE *iq = fopen("/tmp/pen_ime_req", "r");
            if (iq) {
                char cap[2600]; memset(cap, 0, sizeof(cap));
                size_t n = fread(cap, 1, sizeof(cap) - 1, iq);
                fclose(iq);
                remove("/tmp/pen_ime_req");
                if (n > 0) {
                    char *maxs = cap, *nl = strchr(cap, '\n');
                    char initial[1500] = "", hint[600] = "";
                    if (nl) { *nl = 0; snprintf(initial, sizeof(initial), "%s", nl + 1); char *nl2 = strchr(initial, '\n'); if (nl2) { *nl2 = 0; snprintf(hint, sizeof(hint), "%s", nl2 + 1); } }
                    int maxlen = atoi(maxs); if (maxlen <= 0) maxlen = 128;
                    of_game_request_ime("pen_ime", initial, hint, maxlen);
                }
            }
        }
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
            } else if (ev.type == OF_GAME_EVENT_IME_RESULT) {
                /* OpenFalcon 系统输入法结果：写 /tmp/pen_ime_res 给 Java 侧取（文件当通道，免加 JNI）。 */
                FILE *rf = fopen("/tmp/pen_ime_res", "w");
                if (rf) {
                    fputs(ev.imeConfirmed ? "1\n" : "0\n", rf);
                    fputs(ev.imeText, rf);
                    fclose(rf);
                }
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
        if (frames % 120 == 0) {
            int64_t now = nowNs();
            double sec = (double)(now - fpsStart) / 1e9;
            if (sec > 0.5) {
                fprintf(stderr, "[jvmhost] fps=%.1f (%.1f ms/frame)\n", 120.0 / sec, sec * 1000.0 / 120.0);
                fpsStart = now;
            }
        }
        {
            int64_t spent = nowNs() - cur;
            int64_t budget = 16600000LL - spent;
            if (budget > 1000000LL) usleep((useconds_t)(budget / 1000));
        }
    }
done:
    fprintf(stderr, "[jvmhost] exit after %d frames\n", frames);
    return 0;
}

int main(int argc, char **argv) {

    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--app-dir") == 0 && i + 1 < argc) {
            snprintf(g_appDir, sizeof(g_appDir), "%s", argv[i + 1]);
        }
    }
    if (g_appDir[0] && access(g_appDir, R_OK) != 0) g_appDir[0] = 0;

    launcher_boot("8001891010070006", "RustedWarfare", g_appDir);

    if (!of_game_init()) {
        fprintf(stderr, "[jvmhost] of_game_init failed\n");
        return 1;
    }
    of_game_set_immersive(true);
    of_game_set_render_size(of_game_width(), of_game_height(), false);
    lb_ui_attach();

    /* 游戏包不再自带/下载 Java：运行环境由独立的「Java 运行环境」应用释放。
       没装好就提示用户去打开那个应用（点了会重新检测）。 */
    while (!lb_jvm_ready()) {
        lb_log("boot: Java runtime missing, ask user to open the Java Runtime app");
        if (!lb_ui_wait_need_java()) { of_game_mark_boot_failed(); return 1; }
    }

    /* 启动器主页：等用户点「启动游戏」按钮 */
    if (!lb_ui_wait_start()) { of_game_shutdown(); return 0; }

    lb_run_supervised(rwx_job, 0);

    of_game_shutdown();
    return 0;
}
