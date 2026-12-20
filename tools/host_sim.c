/* host_sim.c - render the game headless to PPM frames for visual checks (no OpenFalcon runtime) */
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

int main(int argc, char **argv) {
    int w = argc > 1 ? atoi(argv[1]) : 960;
    int h = argc > 2 ? atoi(argv[2]) : 266;
    float seconds = argc > 3 ? (float)atof(argv[3]) : 3.0f;
    const char *outdir = argc > 4 ? argv[4] : "build/frames";

    static uint32_t fb[960 * 266];
    game_init(w, h);

    char path[512];
    int shot = 0;
    float t = 0.0f, next_shot = 0.0f;
    while (t < seconds) {
        game_update(1.0f / 60.0f);
        t += 1.0f / 60.0f;
        if (t >= next_shot) {
            game_render(fb, w);
            snprintf(path, sizeof(path), "%s/f_%02d.ppm", outdir, shot++);
            write_ppm(path, fb, w, h);
            next_shot += seconds / 4.0f;
            if (next_shot < 0.01f) next_shot = 0.01f;
        }
    }
    printf("rendered %d frames to %s\n", shot, outdir);
    return 0;
}
