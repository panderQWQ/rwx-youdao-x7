/* script_test.c - drive the sandbox game with scripted taps, dump frames */
#include "game.h"
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>

static void write_ppm(const char *path, const uint32_t *fb, int w, int h) {
    FILE *f = fopen(path, "wb");
    if (!f) return;
    fprintf(f, "P6\n%d %d\n255\n", w, h);
    for (int i = 0; i < w * h; ++i) {
        uint32_t p = fb[i];
        unsigned char rgb[3] = { (unsigned char)((p >> 16) & 255), (unsigned char)((p >> 8) & 255), (unsigned char)(p & 255) };
        fwrite(rgb, 1, 3, f);
    }
    fclose(f);
}

static uint32_t fb[960 * 266];

static void shot(const char *dir, const char *name, int w, int h) {
    char path[512];
    snprintf(path, sizeof(path), "%s/%s.ppm", dir, name);
    game_render(fb, w);
    write_ppm(path, fb, w, h);
}

static void step(float sec) {
    for (float t = 0; t < sec; t += 1.0f / 60.0f) game_update(1.0f / 60.0f);
}

int main(int argc, char **argv) {
    int w = 960, h = 266;
    const char *outdir = argc > 1 ? argv[1] : "build/frames";
    game_init(w, h);
    shot(outdir, "s0_menu", w, h);

    game_tap(406, 96);   /* 沙盒 tile (index 2 of 6) in the new main menu */
    shot(outdir, "s1_started", w, h);

    /* sidebar palette: first card (x 874..916, y 103..129) */
    game_tap(892, 116);
    shot(outdir, "s2_card_armed", w, h);

    game_tap(300, 90);
    step(0.2f);
    shot(outdir, "s3_placed", w, h);

    /* air tab (x 872+22+11=905, y 88+6) */
    game_tap(872 + 22 + 11, 94);
    shot(outdir, "s4_air_tab", w, h);

    game_tap(892, 116);
    game_tap(420, 80);
    step(0.3f);
    shot(outdir, "s5_air_placed", w, h);

    /* building tab */
    game_tap(872 + 66 + 11, 94);
    shot(outdir, "s6_building_tab", w, h);
    game_tap(892, 116);
    game_tap(520, 110);

    /* team toggle (x 872+2..872+44, y 202..215) */
    game_tap(894, 208);
    step(0.2f);
    shot(outdir, "s7_team_enemy", w, h);

    game_tap(934, 193);   /* next page */
    shot(outdir, "s8_page2", w, h);

    game_debug_dump();
    step(1.0f);
    shot(outdir, "s9_after", w, h);
    return 0;
}
