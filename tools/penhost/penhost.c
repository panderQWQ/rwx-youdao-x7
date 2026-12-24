/* penhost.c — no-OpenFalcon 自立宿主（原型，X7 真机已跑通）
 *
 * 代替 OpenFalcon 宿主：自己造 SHM 帧缓冲 + IPC socketpair + 音频环，
 * setenv 之后 exec `game_arm64 --subengine ...`（游戏侧二进制完全不用改）。
 *
 *  显示  --drm /dev/dri/card0   直接 KMS dumb buffer（面板原生 480x960 竖屏，
 *                                把 960x266 的 UI 转置写进面板，x 起点 113）
 *  输入  --input /dev/input/event4   evdev 单指：ABS_MT_* + BTN_TOUCH
 *  测试  --tap frame:x:y  合成点击（不依赖 evdev）；--shot out.ppm --shot-at f1,f2; --frames N
 *
 * 设备参数（X7 / RK3562，从 device_profile.json + 实测坐标反推）：
 *   panel 480x960 mode，tp_direction=270，screen_x = 960 - raw_y，screen_y = raw_x - 113
 *
 * 注意：miniapp/OpenFalcon 也在用 /dev/dri/card0 时 drmSetMaster 会 EACCES
 *      （Device or resource busy）——那是预期：这条路径只在没有 OpenFalcon 时用。
 */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <unistd.h>
#include <fcntl.h>
#include <errno.h>
#include <sys/mman.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <sys/syscall.h>
#include <sys/stat.h>
#include <signal.h>
#include <linux/input.h>
#include <poll.h>
#ifdef PENHOST_HAVE_DRM
#include <xf86drm.h>
#include <xf86drmMode.h>
#endif

static int my_atoi(const char *p) { int v=0; while (*p>='0' && *p<='9') { v=v*10+(*p-'0'); ++p; } return v; }

/* glibc < 2.27 没有 memfd_create（CV1826 是 2.23）：直接走 syscall，别链接进新符号。 */
static int pen_memfd_create(const char *name, unsigned int flags) {
#ifdef __NR_memfd_create
    return (int)syscall(__NR_memfd_create, name, flags);
#else
    (void)name; (void)flags; errno = ENOSYS; return -1;
#endif
}
static int read_text(const char *path, char *buf, int cap) {
    int fd = open(path, O_RDONLY); if (fd < 0) return -1;
    int n = (int)read(fd, buf, (size_t)cap - 1); close(fd);
    if (n < 0) return -1; buf[n] = 0; return n;
}

#define FMT_MAGIC  0x4F465348u
#define AUD_MAGIC  0x4F464155u
#define PAGE 4096

typedef struct {
    uint32_t magic, version, width, height, stride, frameBytes;
    uint32_t uiOffset[2], uiReadySlot, uiFrameSeq, vfbActive, vfbYOffset, vfbFrameSeq,
             rotate180, bootDone, bootFailed;
} ShmHeader;

typedef struct {
    uint32_t type, param0, param1, reserved;
    float x, y;
    int64_t timestampMs;
    char appId[80];
    char text[1936];
} IpcMsg;


static int g_w = 960, g_h = 266;

#ifdef PENHOST_HAVE_DRM
/* ---------- DRM/KMS 显示输出（no-OpenFalcon 时自己接管屏幕） ----------
 * 面板原生 mode 480x960（竖）；UI 是 960x266 横屏窗口，位于面板 x=113..379 这一带
 * （由 OpenFalcon 的触摸映射反推：screen_x = 960-raw_y, screen_y = raw_x-113）。
 * 直接把 960x266 按该映射转置写进 480x960 的 dumb buffer，扫描时不需要任何旋转。 */
static int g_drmFd = -1;
static uint32_t g_drmCrtc = 0, g_drmConn = 0, g_drmFb = 0;
static uint32_t *g_drmMap = NULL;
static size_t g_drmSize = 0;
static int g_drmW = 480, g_drmH = 960;
static int g_drmXOff = 113;   /* 面板 x 方向的窗口起点 */
static int g_drmRot = 270;    /* 与 tp_direction 同一套坐标系 */

static int drm_init(const char *path, int pw, int ph, int xoff, int rot) {
    g_drmFd = open(path, O_RDWR | O_CLOEXEC);
    if (g_drmFd < 0) { perror("open drm"); return 0; }
    if (drmSetMaster(g_drmFd) != 0) { fprintf(stderr, "[penhost] drmSetMaster failed: %s\n", strerror(errno)); }
    drmModeRes *res = drmModeGetResources(g_drmFd);
    if (!res) { fprintf(stderr, "[penhost] drm resources failed\n"); return 0; }
    drmModeConnector *conn = NULL;
    for (int i = 0; i < res->count_connectors; ++i) {
        drmModeConnector *c = drmModeGetConnector(g_drmFd, res->connectors[i]);
        if (c && c->connection == DRM_MODE_CONNECTED && c->count_modes > 0) { conn = c; break; }
        if (c) drmModeFreeConnector(c);
    }
    if (!conn) { fprintf(stderr, "[penhost] no connected connector\n"); return 0; }
    g_drmConn = conn->connector_id;
    drmModeModeInfo mode = conn->modes[0];
    for (int i = 0; i < conn->count_modes; ++i)
        if (conn->modes[i].hdisplay == pw && conn->modes[i].vdisplay == ph) { mode = conn->modes[i]; break; }
    g_drmW = mode.hdisplay; g_drmH = mode.vdisplay;
    g_drmXOff = xoff; g_drmRot = rot;
    if (g_drmXOff < 0) {
        /* 没给偏移就居中：旋转后 UI 高 266 摆在 480 的面板中段 = 107 —— 和 X7 实测值一致 */
        g_drmXOff = (g_drmRot == 270 || g_drmRot == 90) ? (g_drmW - g_h) / 2 : 0;
        if (g_drmXOff < 0) g_drmXOff = 0;
    }
    drmModeCrtc *crtc = NULL;
    for (int i = 0; i < res->count_crtcs; ++i) {
        drmModeCrtc *c = drmModeGetCrtc(g_drmFd, res->crtcs[i]);
        if (c && c->mode_valid) { crtc = c; break; }
        if (c) drmModeFreeCrtc(c);
    }
    g_drmCrtc = crtc ? crtc->crtc_id : res->crtcs[0];
    if (crtc) drmModeFreeCrtc(crtc);

    struct drm_mode_create_dumb creq; memset(&creq, 0, sizeof creq);
    creq.width = g_drmW; creq.height = g_drmH; creq.bpp = 32;
    if (drmIoctl(g_drmFd, DRM_IOCTL_MODE_CREATE_DUMB, &creq) != 0) { perror("CREATE_DUMB"); return 0; }
    g_drmSize = creq.size;
    if (drmModeAddFB(g_drmFd, g_drmW, g_drmH, 24, 32, creq.pitch, creq.handle, &g_drmFb) != 0) { perror("AddFB"); return 0; }
    struct drm_mode_map_dumb mreq; memset(&mreq, 0, sizeof mreq); mreq.handle = creq.handle;
    if (drmIoctl(g_drmFd, DRM_IOCTL_MODE_MAP_DUMB, &mreq) != 0) { perror("MAP_DUMB"); return 0; }
    g_drmMap = mmap(NULL, g_drmSize, PROT_READ | PROT_WRITE, MAP_SHARED, g_drmFd, mreq.offset);
    if (g_drmMap == MAP_FAILED) { perror("mmap dumb"); return 0; }
    memset(g_drmMap, 0, g_drmSize);
    if (drmModeSetCrtc(g_drmFd, g_drmCrtc, g_drmFb, 0, 0, &g_drmConn, 1, &mode) != 0) { perror("SetCrtc"); return 0; }
    fprintf(stderr, "[penhost] drm %dx%d mode %dx%d crtc=%u fb=%u\n", g_drmW, g_drmH, mode.hdisplay, mode.vdisplay, g_drmCrtc, g_drmFb);
    drmModeFreeConnector(conn);
    drmModeFreeResources(res);
    return 1;
}

/* 把 game 的 w x h 帧拷进面板 buffer（按 tp 映射转置） */
static void drm_present(uint32_t *src, int w, int h) {
    if (!g_drmMap) return;
    for (int sy = 0; sy < h; ++sy) {
        for (int sx = 0; sx < w; ++sx) {
            uint32_t p = src[sy * w + sx];
            int px, py;
            if (g_drmRot == 270) { px = g_drmXOff + sy; py = (g_drmH - 1) - sx; }
            else if (g_drmRot == 90) { px = g_drmXOff + sy; py = sx; }
            else { px = sx; py = sy; }
            if (px < 0 || px >= g_drmW || py < 0 || py >= g_drmH) continue;
            g_drmMap[py * g_drmW + px] = p;
        }
    }
}

#else
/* 没有 libdrm 的构建（armv7/CVI）：DRM 路径不编译，只用 fbdev */
#endif


/* ---------- FBDEV 输出（CVI / CV1826 等无 DRM 的老机型） ----------
 * /dev/fb0 的 virtual_size 是面板尺寸（竖屏），按同样的 tp 映射转置写入。 */
static int g_fbW = 0, g_fbH = 0, g_fbBpp = 0, g_fbStride = 0;
static uint8_t *g_fbMap = NULL;
static int g_fbFd = -1;
static int g_fbXOff = 113, g_fbRot = 270;

static int fbdev_init(const char *path, int xoff, int rot) {
    g_fbFd = open(path, O_RDWR | O_CLOEXEC);
    if (g_fbFd < 0) { perror("open fb"); return 0; }
    /* 面板尺寸/色深从 sysfs 读（手写解析，fscanf 会拉进 glibc 2.38 的 __isoc23_* 符号） */
    {
        char buf[128];
        int n = read_text("/sys/class/graphics/fb0/virtual_size", buf, sizeof buf);
        if (n > 0) {
            char *c = strchr(buf, ',');
            if (c) { g_fbW = my_atoi(buf); g_fbH = my_atoi(c + 1); }
        }
        n = read_text("/sys/class/graphics/fb0/bits_per_pixel", buf, sizeof buf);
        if (n > 0) g_fbBpp = my_atoi(buf);
        n = read_text("/sys/class/graphics/fb0/stride", buf, sizeof buf);
        if (n > 0) g_fbStride = my_atoi(buf);
    }
    if (g_fbBpp == 0) g_fbBpp = 32;
    if (g_fbStride == 0) g_fbStride = g_fbW * (g_fbBpp / 8);
    size_t sz = (size_t)g_fbStride * g_fbH;
    g_fbMap = mmap(NULL, sz, PROT_READ | PROT_WRITE, MAP_SHARED, g_fbFd, 0);
    if (g_fbMap == MAP_FAILED) { perror("mmap fb"); g_fbMap = NULL; return 0; }
    g_fbXOff = xoff; g_fbRot = rot;
    fprintf(stderr, "[penhost] fbdev %dx%d bpp=%d stride=%d\n", g_fbW, g_fbH, g_fbBpp, g_fbStride);
    return 1;
}

static void fbdev_present(uint32_t *src, int w, int h) {
    if (!g_fbMap) return;
    for (int sy = 0; sy < h; ++sy) {
        for (int sx = 0; sx < w; ++sx) {
            uint32_t p = src[sy * w + sx];
            int px, py;
            if (g_fbRot == 270) { px = g_fbXOff + sy; py = g_fbH - 1 - sx; }
            else if (g_fbRot == 90) { px = g_fbXOff + sy; py = sx; }
            else { px = sx; py = sy; }
            if (px < 0 || px >= g_fbW || py < 0 || py >= g_fbH) continue;
            if (g_fbBpp == 32) ((uint32_t *)(g_fbMap + (size_t)py * g_fbStride))[px] = p;
            else if (g_fbBpp == 16) {
                uint32_t r = (p >> 19) & 0x1F, gg = (p >> 10) & 0x3F, b = (p >> 3) & 0x1F;
                ((uint16_t *)(g_fbMap + (size_t)py * g_fbStride))[px] = (uint16_t)((r << 11) | (gg << 5) | b);
            }
        }
    }
}

static int g_shmFd = -1, g_audioFd = -1, g_ipcFd = -1;
static int g_evFd = -1;
static int g_absX = 0, g_absY = 0, g_tracking = -1;
static int g_maxX = 480, g_maxY = 960;   /* 触摸屏原始坐标范围 */
static int g_tpDir = 270, g_tpXOff = 113;
static int g_down = 0;
static int g_framesDone = 0;

static void send_touch(uint32_t phase, float x, float y, uint32_t slot) {
    IpcMsg m; memset(&m, 0, sizeof m);
    m.type = 100; /* TOUCH_EVENT */
    m.param0 = phase; m.param1 = slot; m.x = x; m.y = y; m.timestampMs = 0;
    send(g_ipcFd, &m, sizeof m, MSG_NOSIGNAL);
}

/* 触摸屏原始坐标 -> 横屏工作坐标（960x266）。tpDirection=270 时：
   rawX 与屏幕 y 同向，rawY 与屏幕 x 反向（实测 tpXOffset=113）。 */
static void abs_to_screen(int rx, int ry, float *sx, float *sy) {
    /* 实测（X7, tp_direction=270, tp_xoffset=113）：
       screen_x = 960 - raw_y ; screen_y = raw_x - 113  */
    if (g_tpDir == 270) {
        *sx = (float)g_w - (float)ry;
        *sy = (float)rx - (float)g_tpXOff;
    } else if (g_tpDir == 90) {
        *sx = (float)ry;
        *sy = (float)g_tpXOff + ((float)g_w - (float)rx);
    } else {
        *sx = (float)rx - (float)g_tpXOff;
        *sy = (float)ry;
    }
}

static void poll_input(void) {
    if (g_evFd < 0) return;
    struct pollfd pfd = { g_evFd, POLLIN, 0 };
    static int downSent = 0;
    while (poll(&pfd, 1, 0) > 0 && (pfd.revents & POLLIN)) {
        struct input_event ev;
        ssize_t n = read(g_evFd, &ev, sizeof ev);
        if (n != (ssize_t)sizeof ev) break;
        if (getenv("PENHOST_EVDBG")) fprintf(stderr, "[penhost] ev type=%d code=%d val=%d\n", ev.type, ev.code, ev.value);
        if (ev.type == EV_ABS) {
            if (ev.code == ABS_MT_POSITION_X || ev.code == ABS_X) g_absX = ev.value;
            else if (ev.code == ABS_MT_POSITION_Y || ev.code == ABS_Y) g_absY = ev.value;
            else if (ev.code == ABS_MT_TRACKING_ID) {
                if (ev.value >= 0 && g_tracking < 0) {
                    g_tracking = ev.value; g_down = 1; downSent = 0;
                } else if (ev.value < 0 && g_down) {
                    g_down = 0; g_tracking = -1;
                    float sx, sy; abs_to_screen(g_absX, g_absY, &sx, &sy);
                    fprintf(stderr, "[penhost] touch UP -> %.0f,%.0f\n", sx, sy);
                    send_touch(2, sx, sy, 0);  /* UP */
                    downSent = 0;
                }
            }
        } else if (ev.type == EV_KEY && ev.code == BTN_TOUCH) {
            if (ev.value && !g_down) { g_down = 1; downSent = 0; }
            else if (!ev.value && g_down) { g_down = 0; g_tracking = -1; }
        } else if (ev.type == EV_SYN && ev.code == SYN_REPORT) {
            if (g_down && !downSent) {
                /* 坐标要等 SYN_REPORT 才齐：TRACKING_ID 先到，X/Y 在后 */
                float sx, sy; abs_to_screen(g_absX, g_absY, &sx, &sy);
                fprintf(stderr, "[penhost] touch DOWN raw=%d,%d -> %.0f,%.0f\n", g_absX, g_absY, sx, sy);
                send_touch(0, sx, sy, 0);  /* DOWN */
                downSent = 1;
            } else if (g_down && downSent) {
                float sx, sy; abs_to_screen(g_absX, g_absY, &sx, &sy);
                static int lastx = -1, lasty = -1;
                if ((int)sx != lastx || (int)sy != lasty) {
                    lastx = (int)sx; lasty = (int)sy;
                    send_touch(1, sx, sy, 0);  /* MOVE */
                }
            }
        }
    }
}

static ShmHeader *g_hdr = NULL;
static uint8_t *g_map = NULL;
static size_t g_mapSize = 0;

static int make_shm(int w, int h) {
    size_t fb = (size_t)w * h * 4;
    size_t fbal = (fb + PAGE - 1) & ~(size_t)(PAGE - 1);
    g_mapSize = PAGE + fbal * 2;
    g_shmFd = pen_memfd_create("penhost-fb", 0);
    if (g_shmFd < 0) { perror("memfd"); return 0; }
    if (ftruncate(g_shmFd, (off_t)g_mapSize) != 0) { perror("ftruncate"); return 0; }
    g_map = mmap(NULL, g_mapSize, PROT_READ | PROT_WRITE, MAP_SHARED, g_shmFd, 0);
    if (g_map == MAP_FAILED) { perror("mmap"); return 0; }
    memset(g_map, 0, g_mapSize);
    g_hdr = (ShmHeader *)g_map;
    g_hdr->magic = FMT_MAGIC;
    g_hdr->version = 1;
    g_hdr->width = (uint32_t)w;
    g_hdr->height = (uint32_t)h;
    g_hdr->stride = (uint32_t)(w * 4);
    g_hdr->frameBytes = (uint32_t)fb;
    g_hdr->uiOffset[0] = PAGE;
    g_hdr->uiOffset[1] = (uint32_t)(PAGE + fbal);
    g_hdr->uiReadySlot = 0;
    return 1;
}

static int make_audio(void) {
    size_t sz = 48 + 32 + 32 + 8192 * 2 * 2 + 64;
    g_audioFd = pen_memfd_create("penhost-audio", 0);
    if (g_audioFd < 0) return 0;
    ftruncate(g_audioFd, (off_t)sz);
    void *m = mmap(NULL, sz, PROT_READ | PROT_WRITE, MAP_SHARED, g_audioFd, 0);
    if (m == MAP_FAILED) return 0;
    memset(m, 0, sz);
    *(uint32_t *)m = AUD_MAGIC;
    ((uint32_t *)m)[1] = 1;
    ((uint32_t *)m)[2] = 48000;
    ((uint32_t *)m)[3] = 2;
    ((uint32_t *)m)[4] = 8192;
    return 1;
}

int main(int argc, char **argv) {
    const char *gamePath = NULL, *appDir = NULL, *shot = NULL;
    int maxFrames = 600;
    int shotAt[32]; int nShotAt = 0;
    const char *shotAtArg = NULL;
    const char *drmPath = NULL;
    const char *fbPath = NULL;
    const char *drmDump = NULL;
    int drmDumpFrame = 0;
    struct { int frame; int x, y; int done; } taps[16]; int nTaps = 0;
    for (int i = 1; i < argc; ++i) {
        if (!strcmp(argv[i], "--game") && i + 1 < argc) gamePath = argv[++i];
        else if (!strcmp(argv[i], "--app-dir") && i + 1 < argc) appDir = argv[++i];
        else if (!strcmp(argv[i], "--shot") && i + 1 < argc) shot = argv[++i];
        else if (!strcmp(argv[i], "--frames") && i + 1 < argc) maxFrames = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--w") && i + 1 < argc) g_w = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--h") && i + 1 < argc) g_h = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--input") && i + 1 < argc) g_evFd = open(argv[++i], O_RDONLY | O_NONBLOCK);
        else if (!strcmp(argv[i], "--maxx") && i + 1 < argc) g_maxX = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--maxy") && i + 1 < argc) g_maxY = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--tpdir") && i + 1 < argc) g_tpDir = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--tpxoff") && i + 1 < argc) g_tpXOff = my_atoi(argv[++i]);
        else if (!strcmp(argv[i], "--shot-at") && i + 1 < argc) shotAtArg = argv[++i];
        else if (!strcmp(argv[i], "--drm") && i + 1 < argc) drmPath = argv[++i];
        else if (!strcmp(argv[i], "--fb") && i + 1 < argc) fbPath = argv[++i];
        else if (!strcmp(argv[i], "--drm-dump") && i + 1 < argc) { drmDump = argv[++i]; drmDumpFrame = my_atoi(argv[++i]); }
        else if (!strcmp(argv[i], "--tap") && i + 1 < argc && nTaps < 16) {
            const char *q = argv[++i];
            int fr = 0, tx = 0, ty = 0;
            while (*q && *q != ':') { fr = fr * 10 + (*q - '0'); ++q; }
            if (*q == ':') ++q;
            while (*q && *q != ':') { tx = tx * 10 + (*q - '0'); ++q; }
            if (*q == ':') ++q;
            while (*q) { ty = ty * 10 + (*q - '0'); ++q; }
            taps[nTaps].frame = fr; taps[nTaps].x = tx; taps[nTaps].y = ty; taps[nTaps].done = 0; ++nTaps;
        }
    }
    if (!gamePath) {
        fprintf(stderr,
                "usage: penhost --game <game_arm64> --app-dir <dir>\n"
                "       [--drm /dev/dri/card0] [--input /dev/input/event4 --tpdir 270 --tpxoff 113]\n"
                "       [--tap frame:x:y]... [--shot out.ppm] [--shot-at f1,f2] [--frames N]\n");
        return 2;
    }

    if (shotAtArg) {
        const char *p = shotAtArg;
        while (*p && nShotAt < 32) {
            int v = my_atoi(p);
            if (v > 0) shotAt[nShotAt++] = v;
            while (*p && *p != ',') ++p;
            if (*p == ',') ++p;
        }
    }
#ifdef PENHOST_HAVE_DRM
    if (drmPath) drm_init(drmPath, 0, 0, -1, 270);   /* 面板尺寸从 connector 读，偏移自动居中 */
#else
    (void)drmPath;
#endif
    if (fbPath) fbdev_init(fbPath, 113, 270);
    if (!make_shm(g_w, g_h)) return 1;
    make_audio();
    int sp[2];
    if (socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_CLOEXEC, 0, sp) != 0) { perror("socketpair"); return 1; }
    g_ipcFd = sp[0];

    char shmEnv[32], ipcEnv[32], audEnv[32];
    snprintf(shmEnv, sizeof shmEnv, "%d", g_shmFd);
    snprintf(ipcEnv, sizeof ipcEnv, "%d", sp[1]);
    snprintf(audEnv, sizeof audEnv, "%d", g_audioFd);
    setenv("OPENFALCON_SHM_FD", shmEnv, 1);
    setenv("OPENFALCON_IPC_FD", ipcEnv, 1);
    setenv("OPENFALCON_AUDIO_SHM_FD", audEnv, 1);
    /* 语言：OpenFalcon 宿主会给子进程设 LANG=zh_CN.utf8，这里自己设，否则界面是英文 */
    setenv("LANG", "zh_CN.utf8", 1);
    setenv("LC_ALL", "zh_CN.utf8", 1);
    /* GPU 运行时（libmali/EGL）在设备上属 OpenFalcon 的 gpu-runtime；没有 OpenFalcon 时退回系统 libGL */
    {
        const char *old = getenv("LD_LIBRARY_PATH");
        char np[1024];
        snprintf(np, sizeof np, "%s/userdisk/openfalcon/current/gpu-runtime/mali/lib:%s/userdisk/openfalcon/current/gpu-runtime/lib:/usr/lib%s%s",
                 "", "", old ? ":" : "", old ? old : "");
        setenv("LD_LIBRARY_PATH", np, 1);
    }

    pid_t pid = fork();
    if (pid == 0) {
        /* child: close host end, exec game */
        close(sp[0]);
        /* socketpair 带 SOCK_CLOEXEC：exec 前必须把子端 FD_CLOEXEC 清掉，否则游戏一启动就看不见 IPC fd */
        fcntl(sp[1], F_SETFD, 0);
        char *args[8]; int n = 0;
        args[n++] = (char *)gamePath;
        args[n++] = "--subengine";
        if (appDir) { args[n++] = "--app-dir"; args[n++] = (char *)appDir; }
        args[n] = NULL;
        execv(gamePath, args);
        perror("execv");
        _exit(127);
    }
    close(sp[1]);

    /* host loop: receive frames, count, optionally write a PPM */
    int frames = 0, wrote = 0;
    while (frames < maxFrames) {
        poll_input();
        IpcMsg msg;
        ssize_t n = recv(g_ipcFd, &msg, sizeof msg, MSG_DONTWAIT);
        if (n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) { usleep(4000); continue; }
        if (n <= 0) break;
        if (msg.type == 2 || msg.type == 104) {  /* NAV_REQUEST(退出) / SHUTDOWN */
            fprintf(stderr, "[penhost] game asked to exit (type=%u)\n", msg.type);
            break;
        }
        if (msg.type == 1) { /* FRAME_PRESENTED */
            ++frames;
            if (g_fbMap) {
                int slot = (int)(msg.param1 & 1);
                fbdev_present((uint32_t *)(g_map + g_hdr->uiOffset[slot]), g_w, g_h);
            }
#ifdef PENHOST_HAVE_DRM
            if (g_drmMap) {
                int slot = (int)(msg.param1 & 1);
                drm_present((uint32_t *)(g_map + g_hdr->uiOffset[slot]), g_w, g_h);
                if (drmDump && frames == drmDumpFrame) {
                    FILE *df = fopen(drmDump, "wb");
                    if (df) {
                        fprintf(df, "P6\n%d %d\n255\n", g_drmW, g_drmH);
                        for (int k = 0; k < g_drmW * g_drmH; ++k) {
                            uint32_t p = g_drmMap[k];
                            unsigned char rgb[3] = { (unsigned char)((p >> 16) & 255), (unsigned char)((p >> 8) & 255), (unsigned char)(p & 255) };
                            fwrite(rgb, 1, 3, df);
                        }
                        fclose(df);
                        fprintf(stderr, "[penhost] drm dump %s at %d\n", drmDump, frames);
                    }
                    drmDump = NULL;
                }
            }
#endif
            for (int ti = 0; ti < nTaps; ++ti) {
                if (!taps[ti].done && taps[ti].frame == frames) {
                    taps[ti].done = 1;
                    fprintf(stderr, "[penhost] synthetic tap %d,%d at frame %d\n", taps[ti].x, taps[ti].y, frames);
                    send_touch(0, (float)taps[ti].x, (float)taps[ti].y, 0);
                    usleep(60000);
                    send_touch(2, (float)taps[ti].x, (float)taps[ti].y, 0);
                }
            }
            for (int si = 0; si < nShotAt; ++si) {
                if (shotAt[si] == frames && shot) {
                    int slot = (int)(msg.param1 & 1);
                    uint32_t *px = (uint32_t *)(g_map + g_hdr->uiOffset[slot]);
                    char path[600]; snprintf(path, sizeof path, "%s_%d.ppm", shot, frames);
                    FILE *f = fopen(path, "wb");
                    if (f) {
                        fprintf(f, "P6\n%d %d\n255\n", g_w, g_h);
                        for (int k = 0; k < g_w * g_h; ++k) {
                            uint32_t p = px[k];
                            unsigned char rgb[3] = { (unsigned char)((p >> 16) & 255), (unsigned char)((p >> 8) & 255), (unsigned char)(p & 255) };
                            fwrite(rgb, 1, 3, f);
                        }
                        fclose(f);
                        fprintf(stderr, "[penhost] shot %s\n", path);
                    }
                }
            }
            if (shot && nShotAt == 0 && !wrote && frames > 30) {
                int slot = (int)(msg.param1 & 1);
                uint32_t *px = (uint32_t *)(g_map + g_hdr->uiOffset[slot]);
                FILE *f = fopen(shot, "wb");
                if (f) {
                    fprintf(f, "P6\n%d %d\n255\n", g_w, g_h);
                    for (int i = 0; i < g_w * g_h; ++i) {
                        uint32_t p = px[i];
                        unsigned char rgb[3] = { (unsigned char)((p >> 16) & 255), (unsigned char)((p >> 8) & 255), (unsigned char)(p & 255) };
                        fwrite(rgb, 1, 3, f);
                    }
                    fclose(f);
                }
                fprintf(stderr, "[penhost] wrote %s at frame %d\n", shot, frames);
                wrote = 1;
                break;
            }
        }
    }
    kill(pid, SIGTERM);
    waitpid(pid, NULL, 0);
#ifdef PENHOST_HAVE_DRM
    if (g_drmFd >= 0) {
        drmModeSetCrtc(g_drmFd, g_drmCrtc, 0, 0, 0, NULL, 0, NULL);  /* 还屏给系统 */
        drmDropMaster(g_drmFd);
        close(g_drmFd);
    }
#endif
    return 0;
}
