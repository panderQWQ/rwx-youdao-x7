/* launcher_ui.h — 启动器图形界面（直接画 OpenFalcon SHM 帧缓冲，纯软件）
 *
 * 画布 960x266（设备竖屏 266 宽 / 960 高，这里按横屏工作坐标）。
 * 笔上的 C 宿主没有 freetype：中文提示语是构建期预渲染的 alpha 位图，
 * 数字/字母用生成的字形图集拼。
 *
 * 依赖：launcher_ui_assets.h（由 gen_ui_assets.py 生成）
 */
#ifndef LAUNCHER_UI_H
#define LAUNCHER_UI_H

#include <stdint.h>
#include <math.h>
#include <string.h>
#include <stdio.h>

#include "launcher_ui_assets.h"

static uint32_t *g_ui_fb = 0;
static int g_ui_w = 0, g_ui_h = 0;

/* ---- 分辨率自适配 ----
 * 界面按 960x266 参考画布设计：把参考图里的像素 y 换算成
 * 相对高度的千分比，绘制时乘当前高度。宽度类尺寸按高度等比缩放，
 * 保证不同分辨率下布局比例一致、不会被压扁或裁掉。
 */
static int lb_vh(int ref_y)   /* 参考画布中的 y 像素 -> 当前画布 y */
{
    return (int)((float)ref_y / 266.0f * (float)g_ui_h + 0.5f);
}
static int lb_sc(int ref_size) /* 参考画布中的尺寸 -> 当前画布尺寸 */
{
    int v = (int)((float)ref_size / 266.0f * (float)g_ui_h + 0.5f);
    return v < 1 ? 1 : v;
}

/* 取当前待绘制的 SHM 帧缓冲 */
static int lb_ui_begin(void);
static void lb_ui_present(void);

/* ---- 基本图元 ---- */

static void lb_fill_rect(int x, int y, int w, int h, uint32_t color)
{
    if (!g_ui_fb) return;
    if (x < 0) { w += x; x = 0; }
    if (y < 0) { h += y; y = 0; }
    if (x + w > g_ui_w) w = g_ui_w - x;
    if (y + h > g_ui_h) h = g_ui_h - y;
    for (int j = 0; j < h; ++j) {
        uint32_t *row = g_ui_fb + (size_t)(y + j) * (size_t)g_ui_w + x;
        for (int i = 0; i < w; ++i) row[i] = color;
    }
}

/* 填充圆角矩形（半径 r）：用逐行边界近似，够用且便宜 */
static void lb_fill_round(int x, int y, int w, int h, int r, uint32_t color)
{
    if (r * 2 > w) r = w / 2;
    if (r * 2 > h) r = h / 2;
    lb_fill_rect(x + r, y, w - 2 * r, h, color);
    lb_fill_rect(x, y + r, r, h - 2 * r, color);
    lb_fill_rect(x + w - r, y + r, r, h - 2 * r, color);
    for (int j = 0; j < r; ++j) {
        /* 上/下两端的圆角行，宽度按圆方程裁剪 */
        float dy = (float)(r - j) - 0.5f;
        float dx = (float)r - sqrtf((float)r * (float)r - dy * dy);
        int cut = (int)(dx + 0.5f);
        lb_fill_rect(x + cut, y + j, w - 2 * cut, 1, color);
        lb_fill_rect(x + cut, y + h - 1 - j, w - 2 * cut, 1, color);
    }
}

/* 把 alpha 位图以给定颜色混到帧缓冲（alpha=0..255）；stride=源位图每行字节数 */
static void lb_blend_alpha_stride(int dx, int dy, int w, int h, const unsigned char *a,
                                  int stride, uint32_t color)
{
    if (!g_ui_fb) return;
    uint32_t sr = (color >> 16) & 0xFF, sg = (color >> 8) & 0xFF, sb = color & 0xFF;
    for (int j = 0; j < h; ++j) {
        int py = dy + j;
        if (py < 0 || py >= g_ui_h) continue;
        const unsigned char *arow = a + (size_t)j * (size_t)stride;
        uint32_t *row = g_ui_fb + (size_t)py * (size_t)g_ui_w;
        for (int i = 0; i < w; ++i) {
            int px = dx + i;
            if (px < 0 || px >= g_ui_w) continue;
            unsigned int al = arow[i];
            if (!al) continue;
            uint32_t d = row[px];
            uint32_t dr = (d >> 16) & 0xFF, dg = (d >> 8) & 0xFF, db = d & 0xFF;
            unsigned int r = (sr * al + dr * (255 - al)) / 255;
            unsigned int g = (sg * al + dg * (255 - al)) / 255;
            unsigned int b = (sb * al + db * (255 - al)) / 255;
            row[px] = (r << 16) | (g << 8) | b;
        }
    }
}

static void lb_blend_alpha(int dx, int dy, int w, int h, const unsigned char *a, uint32_t color)
{
    lb_blend_alpha_stride(dx, dy, w, h, a, w, color);
}

static void lb_draw_img(int x, int y, const LbImg *img, uint32_t color)
{
    lb_blend_alpha(x, y, img->w, img->h, img->a, color);
}

/* 用字形图集画 ASCII 字符串，返回结束 x。size: 0=大 1=中 2=小 */
static int lb_draw_ascii(int x, int y, const char *s, int size, uint32_t color)
{
    const unsigned char *atlas;
    const LbGlyph *gl;
    int aw;
    if (size == 0) { atlas = lb_atlas0; gl = lb_glyphs0; aw = lb_atlas0_w; }
    else if (size == 1) { atlas = lb_atlas1; gl = lb_glyphs1; aw = lb_atlas1_w; }
    else { atlas = lb_atlas2; gl = lb_glyphs2; aw = lb_atlas2_w; }
    for (; *s; ++s) {
        unsigned char c = (unsigned char)*s;
        if (c < 32 || c > 126) continue;
        const LbGlyph *g = &gl[c - 32];
        if (g->w > 0)
            lb_blend_alpha_stride(x + g->ox, y + g->oy, g->w, g->h,
                                  atlas + g->x + (size_t)g->y * (size_t)aw, aw, color);
        x += g->adv;
    }
    return x;
}

/* ASCII 字符串像素宽（用于右对齐/居中） */
static int lb_ascii_width(const char *s, int size)
{
    const LbGlyph *gl;
    if (size == 0) gl = lb_glyphs0;
    else if (size == 1) gl = lb_glyphs1;
    else gl = lb_glyphs2;
    int x = 0;
    for (; *s; ++s) {
        unsigned char c = (unsigned char)*s;
        if (c < 32 || c > 126) continue;
        x += gl[c - 32].adv;
    }
    return x;
}

/* ---- 组合式：启动器一屏 ---- */

/* 背景：深色渐变 + 顶部品牌条 */
static void lb_ui_bg(void)
{
    for (int y = 0; y < g_ui_h; ++y) {
        /* 0x0B0D12 → 0x1A2030 的纵向渐变 */
        float t = (float)y / (float)(g_ui_h > 1 ? g_ui_h - 1 : 1);
        int r = (int)(11 + (26 - 11) * t), g = (int)(13 + (32 - 13) * t), b = (int)(18 + (48 - 18) * t);
        uint32_t c = (uint32_t)((r << 16) | (g << 8) | b);
        lb_fill_rect(0, y, g_ui_w, 1, c);
    }
}

/* 圆角进度条：x,y,w,h 为外框；ratio 0..1 */
static void lb_ui_progress(int x, int y, int w, int h, float ratio)
{
    if (ratio < 0) ratio = 0;
    if (ratio > 1) ratio = 1;
    lb_fill_round(x, y, w, h, h / 2, 0x1E2430);
    int fillw = (int)((w - 4) * ratio);
    if (fillw > 0)
        lb_fill_round(x + 2, y + 2, fillw, h - 4, (h - 4) / 2, 0x3EA6FF);
}

/* 底部小字：设备型号 / appid */
static void lb_ui_footer(const char *device)
{
    int y = g_ui_h - lb_sc(24);
    lb_draw_img(40, y, &lb_img_label_device, 0x5A6577);
    lb_draw_ascii(40 + lb_img_label_device.w + 6, y + 8, device ? device : "unknown", 2, 0x5A6577);
}

/* ---- 主页：「启动游戏」+「上传日志」两个按钮 ---- */

/* 上传状态：0=无 1=成功 2=失败 3=上传中 */
static int g_upload_state = 0;

/* 按钮矩形（绘制和命中判定共用同一份几何） */
static void lb_ui_btn_rect(int *bx, int *by, int *bw, int *bh)
{
    *bw = lb_sc(300); *bh = lb_sc(64);
    *bx = (g_ui_w - *bw) / 2;
    /* 按钮组（启动+间距+上传+状态行）锚定在下半区中央 */
    *by = g_ui_h / 2 + lb_sc(2);
}

/* 上传按钮：在启动按钮下方 */
static void lb_ui_btn_upload_rect(int *bx, int *by, int *bw, int *bh)
{
    int rx, ry, rw, rh;
    lb_ui_btn_rect(&rx, &ry, &rw, &rh);
    *bw = rw; *bh = lb_sc(50);
    *bx = rx;
    *by = ry + rh + lb_sc(10);   /* 紧跟启动按钮下方 */
}

static void lb_ui_home(void)
{
    if (!g_ui_fb) return;
    lb_ui_bg();
    lb_fill_rect(0, 0, g_ui_w, lb_sc(3), 0x3EA6FF);

    /* 标题 */
    /* 标题 + 说明（顶部区），标题字号不缩（位图固定），只按高度排 y */
    const LbImg *title = &lb_img_title_home;
    const LbImg *hint = &lb_img_hint_home;
    int blockH = title->h + lb_sc(10) + hint->h;
    int ty = (g_ui_h / 2 - blockH) / 2 - lb_sc(6);   /* 标题块在按钮上方的剩余空间里居中 */
    if (ty < lb_sc(8)) ty = lb_sc(8);
    lb_draw_img((g_ui_w - title->w) / 2, ty, title, 0xFFFFFF);
    /* 上传结果提示直接占用说明行（屏幕太矮，按钮下方没有位置，画在下面会压住按钮） */
    if (g_upload_state == 1 || g_upload_state == 2) {
        const LbImg *m = (g_upload_state == 1) ? &lb_img_hint_uploadok : &lb_img_hint_uploadfail;
        lb_draw_img((g_ui_w - m->w) / 2, ty + title->h + lb_sc(10), m,
                    g_upload_state == 2 ? 0xFF8A8A : 0x8A93A6);
    } else {
        lb_draw_img((g_ui_w - hint->w) / 2, ty + title->h + lb_sc(10), hint, 0x8A93A6);
    }

    /* 启动按钮：圆角 + 高亮边 */
    int bx, by, bw, bh;
    lb_ui_btn_rect(&bx, &by, &bw, &bh);
    lb_fill_round(bx, by, bw, bh, 12, 0x3EA6FF);
    lb_fill_round(bx + 2, by + 2, bw - 4, bh - 4, 10, 0x1B3A5C);
    const LbImg *btn = &lb_img_btn_start;
    lb_draw_img(bx + (bw - btn->w) / 2, by + (bh - btn->h) / 2, btn, 0xFFFFFF);

    /* 上传日志按钮：小一号，灰蓝色 */
    int ux, uy, uw, uh;
    lb_ui_btn_upload_rect(&ux, &uy, &uw, &uh);
    lb_fill_round(ux, uy, uw, uh, 10, 0x3A4456);
    lb_fill_round(ux + 2, uy + 2, uw - 4, uh - 4, 8, 0x232B38);
    const LbImg *ub = &lb_img_btn_upload;
    lb_draw_img(ux + (uw - ub->w) / 2, uy + (uh - ub->h) / 2, ub, 0xBFC8D8);

    lb_ui_footer(launcher_device_name());
}

/* ---- 上传日志的问题描述页：点一下屏幕调起系统输入法，输入完回主页 ----
   desc 由调用方给缓冲区；返回 1=拿到了描述（可能为空串），0=返回键退出 */
static int g_updesc_state = 0;   /* 0=还没输入 1=已输入 2=已提交（画「上传中」） */

static void lb_ui_uploaddesc(const char *device, const char *desc, int got)
{
    if (!g_ui_fb) return;
    lb_ui_bg();
    lb_fill_rect(0, 0, g_ui_w, lb_sc(3), 0x3EA6FF);
    const LbImg *title = &lb_img_title_upload;
    const LbImg *hint = got ? (desc && desc[0] ? &lb_img_hint_uploaded : &lb_img_hint_uploadskip)
                            : &lb_img_hint_uploadwait;
    int ty = lb_vh(36);
    lb_draw_img((g_ui_w - title->w) / 2, ty, title, 0xFFFFFF);
    int hy = ty + title->h + 12;
    lb_draw_img((g_ui_w - hint->w) / 2, hy, hint, 0x8A93A6);

    /* 已输入的描述：贴底显示（超长截断），空则只显示上面那行提示 */
    int by = g_ui_h - 40;
    lb_fill_round(lb_sc(60), by, g_ui_w - lb_sc(120), 32, 8, 0x1B3A5C);
    if (desc && desc[0]) {
        char cut[64]; snprintf(cut, sizeof(cut), "%s", desc);
        lb_draw_ascii((g_ui_w - lb_ascii_width(cut, 2)) / 2, by + 8, cut, 2, 0xFFFFFF);
    }
    (void)device;
}

/* 进入就要填描述：自动调起系统输入法，结果回来后等用户点一下确认上传；
   没结果时点屏幕可再次调起。返回 1=确认上传（desc 可空），0=取消回主页。 */
static int lb_ui_upload_ask(char *desc, size_t cap)
{
    desc[0] = 0;
    int got = 0;      /* 收到过输入法结果 */
    int asked = 0;    /* 已调起过输入法 */
    for (;;) {
        if (lb_ui_begin()) {
            lb_ui_uploaddesc(launcher_device_name(), desc, got);
            lb_ui_present();
            if (!asked) {
                asked = 1;
                of_game_request_ime("pen_upload", desc, "说说遇到的问题（可留空）", 62);
            }
        }
        OfGameEvent ev;
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_NAVIGATE_BACK || ev.type == OF_GAME_EVENT_SHUTDOWN) {
                of_game_close_ime("pen_upload");
                return 0;
            }
            if (ev.type == OF_GAME_EVENT_IME_RESULT) {
                /* 取消（confirmed=false）也算拿到结果：正文留空，之后点屏幕直接上传 */
                if (ev.imeConfirmed) snprintf(desc, cap, "%s", ev.imeText);
                got = 1;
            } else if (ev.type == OF_GAME_EVENT_TOUCH && ev.touchPhase == OF_GAME_TOUCH_DOWN) {
                if (got) return 1;   /* 有内容了，这一下算确认 */
                of_game_request_ime("pen_upload", desc, "说说遇到的问题（可留空）", 62);
            }
        }
        usleep(30000);
    }
}

/* 画主页并等待点击。返回 1=点了启动，0=返回键退出 */
static int lb_ui_wait_start(void)
{
    g_upload_state = 0;
    for (;;) {
        if (!lb_ui_begin()) return 0;
        lb_ui_home();
        lb_ui_present();

        OfGameEvent ev;
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_NAVIGATE_BACK || ev.type == OF_GAME_EVENT_SHUTDOWN) return 0;
            if (ev.type == OF_GAME_EVENT_TOUCH && ev.touchPhase == OF_GAME_TOUCH_DOWN) {
                int bx, by, bw, bh;
                lb_ui_btn_rect(&bx, &by, &bw, &bh);
                /* 触摸坐标是自上而下，与绘制同向，直接比较 */
                if (ev.x >= bx && ev.x < bx + bw && ev.y >= by && ev.y < by + bh) return 1;
                int ux, uy, uw, uh;
                lb_ui_btn_upload_rect(&ux, &uy, &uw, &uh);
                if (ev.x >= ux && ev.x < ux + uw && ev.y >= uy && ev.y < uy + uh) {
                    /* 点了上传：先让用户填一句问题描述（可留空），再上传（带环境信息） */
                    static char desc[256]; desc[0] = 0;
                    if (!lb_ui_upload_ask(desc, sizeof(desc))) continue;
                    g_upload_state = 3;
                    if (!lb_ui_begin()) break;
                    lb_ui_home();
                    lb_ui_present();
                    int rc = lb_manual_upload_log(desc);
                    g_upload_state = (rc == 0) ? 1 : 2;
                }
            }
        }
        usleep(30000);
    }
}

/* 下载/解压进度页。
   stage: 0=检查 1=下载 2=解压 3=启动 4=失败
   cur/total: 字节；errmsg: 失败时的原因（ASCII，可空） */
static void lb_ui_screen(const char *device, int stage, long long cur, long long total, const char *errmsg)
{
    if (!g_ui_fb) return;

    lb_ui_bg();

    /* 顶部品牌条（16px 高的细条 + 左侧小圆点） */
    lb_fill_rect(0, 0, g_ui_w, lb_sc(3), 0x3EA6FF);

    const LbImg *title = &lb_img_title_check;
    const LbImg *hint = &lb_img_hint_check;
    uint32_t titlecolor = 0xFFFFFF;
    if (stage == 1) { title = &lb_img_title_download; hint = &lb_img_hint_once; }
    else if (stage == 2) { title = &lb_img_title_extract; hint = &lb_img_hint_extract; }
    else if (stage == 3) { title = &lb_img_title_start; hint = &lb_img_hint_start; }
    else if (stage == 5) { title = &lb_img_title_verify; hint = &lb_img_hint_verify; }
    else if (stage == 4) { title = &lb_img_title_fail; hint = &lb_img_hint_retry; titlecolor = 0xFF6B6B; }
    else if (stage == 7) { title = &lb_img_title_needjava; hint = &lb_img_hint_needjava; titlecolor = 0xFFB454; }
    else if (stage == 6) { title = &lb_img_title_crash; hint = &lb_img_hint_crash; titlecolor = 0xFF6B6B; }

    /* 标题：垂直居中偏上 */
    int ty = lb_vh(36);
    lb_draw_img((g_ui_w - title->w) / 2, ty, title, titlecolor);

    /* 说明文字 */
    int hy = ty + title->h + 12;
    lb_draw_img((g_ui_w - hint->w) / 2, hy, hint, 0x8A93A6);

    /* 进度条或转圈提示 */
    if (stage == 1 || stage == 2 || stage == 3 || stage == 5) {
        int bw = (int)((float)g_ui_w * 0.50f); int bh = lb_sc(22);
        int bx = (g_ui_w - bw) / 2;
        int by = hy + hint->h + lb_sc(34);
        float ratio = 0.0f;
        if (stage == 2 || stage == 3 || stage == 5) ratio = 1.0f;
        else if (total > 0) ratio = (float)cur / (float)total;
        lb_ui_progress(bx, by, bw, bh, ratio);

        /* 百分比：进度条右侧（垂直居中于条） */
        char pct[16];
        int p = (int)(ratio * 100.0f + 0.5f);
        snprintf(pct, sizeof(pct), "%d", p);
        int pctw = lb_ascii_width(pct, 0) + lb_img_label_pct.w + lb_sc(4);
        int px = bx + bw + lb_sc(12);
        if (px + pctw > g_ui_w - lb_sc(8)) px = g_ui_w - lb_sc(8) - pctw;
        int py = by + (bh - 28) / 2 - 2;
        int endx = lb_draw_ascii(px, py, pct, 0, 0xFFFFFF);
        lb_draw_img(endx + 2, py + 10, &lb_img_label_pct, 0x8A93A6);
        (void)pctw;

        /* 字节数：条下方居中；超过 footer 区则不画（避免重叠） */
        if (stage == 1 && total > 0) {
            char buf[64];
            snprintf(buf, sizeof(buf), "%.1f / %.1f", (double)cur / 1048576.0, (double)total / 1048576.0);
            int bw2 = lb_ascii_width(buf, 2) + lb_img_label_mb.w + lb_sc(4);
            int byy = by + bh + lb_sc(10);
            int footTop = g_ui_h - lb_sc(24);
            if (byy + lb_sc(12) <= footTop) {
                int bxx = bx + (bw - bw2) / 2;
                lb_draw_ascii(bxx, byy, buf, 2, 0x8A93A6);
                lb_draw_img(bxx + lb_ascii_width(buf, 2) + lb_sc(4), byy, &lb_img_label_mb, 0x8A93A6);
            }
        }
    } else if (stage == 4 && errmsg && errmsg[0]) {
        lb_draw_ascii((g_ui_w - (int)strlen(errmsg) * 8) / 2, hy + hint->h + 24, errmsg, 2, 0x8A93A6);
    }

    lb_ui_footer(device);
}

/* ---- SHM 帧缓冲接入（由宿主在 of_game_init 之后调用） ---- */

static int lb_ui_begin(void)
{
    /* 同步双缓冲当前槽位（子进程崩溃后父进程接着画时不能写到正在上屏的那块） */
    {
        OfGameContext *c = of_game_global_ctx();
        if (c && c->hdr)
            c->curSlot = (int)(__atomic_load_n(&c->hdr->uiReadySlot, __ATOMIC_ACQUIRE) & 1u);
    }
    g_ui_fb = of_game_backbuffer_argb32();
    g_ui_w = of_game_render_width();
    g_ui_h = of_game_render_height();
    g_screenW = g_ui_w; g_screenH = g_ui_h;   /* 供上传日志里的「屏幕」字段 */
    return g_ui_fb != 0;
}

static void lb_ui_present(void)
{
    of_game_present_software();
}

/* ---- 进度回调 + 首屏桥接 ---- */

static void lb_ui_draw(int stage, long long cur, long long total)
{
    /* 每帧都要重新取缓冲：OpenFalcon 是双缓冲，present 后 backbuffer 会换另一个 slot。
       只取一次会一直画到已被上屏的那个 slot 上，导致画面闪烁/交替。 */
    if (!lb_ui_begin()) return;
    lb_ui_screen(launcher_device_name(), stage, cur, total, 0);
    lb_ui_present();
}

static void lb_ui_progress_cb(int stage, long long cur, long long total)
{
    if (!g_ui_fb) {
        if (!lb_ui_begin()) return;
    }
    /* 允许用返回键取消下载 */
    OfGameEvent ev;
    while (of_game_poll_event(&ev)) {
        if (ev.type == OF_GAME_EVENT_NAVIGATE_BACK || ev.type == OF_GAME_EVENT_SHUTDOWN) {
            g_lb_abort = 1;
        }
    }
    lb_ui_draw(stage, cur, total);
}

/* 显示错误页并等待用户操作（阻塞）。返回 1=用户点按重试，0=按返回键退出 */
static int lb_ui_wait_retry(int stage)
{
    for (;;) {
        lb_ui_draw(stage, 0, 0);
        OfGameEvent ev;
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_NAVIGATE_BACK || ev.type == OF_GAME_EVENT_SHUTDOWN) return 0;
            if (ev.type == OF_GAME_EVENT_TOUCH &&
                (ev.touchPhase == OF_GAME_TOUCH_DOWN || ev.touchPhase == OF_GAME_TOUCH_UP)) return 1;
        }
        usleep(40000);
    }
}

/* 缺少 Java 运行环境提示页：告诉用户去打开「Java 运行环境」应用安装。
   点击屏幕重试（重新检测），返回键退出。 */
static int lb_ui_wait_need_java(void)
{
    for (;;) {
        lb_ui_draw(7, 0, 0);
        OfGameEvent ev;
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_NAVIGATE_BACK || ev.type == OF_GAME_EVENT_SHUTDOWN) return 0;
            if (ev.type == OF_GAME_EVENT_TOUCH &&
                (ev.touchPhase == OF_GAME_TOUCH_DOWN || ev.touchPhase == OF_GAME_TOUCH_UP)) return 1;
        }
        usleep(40000);
    }
}

/* 宿主在 of_game_init 之后调用：把帧缓冲接上并注册进度回调 */
static void lb_ui_attach(void)
{
    if (!lb_ui_begin()) {
        fprintf(stderr, "[launcher-ui] no backbuffer\n");
        return;
    }
    lb_set_progress(lb_ui_progress_cb);
    lb_ui_draw(0, 0, 0);
}

/* 单独画一屏（非下载阶段用） */
static void lb_screen_stage(int stage, long long cur, long long total)
{
    if (!g_ui_fb && !lb_ui_begin()) return;
    lb_ui_draw(stage, cur, total);
}

#endif /* LAUNCHER_UI_H */
