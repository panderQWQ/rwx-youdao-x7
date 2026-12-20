// SPDX-License-Identifier: MIT
#include "openfalcon_game.h"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <ctime>
#include <vector>

namespace {

inline int64_t nowMonotonicNs() {
    struct timespec ts{};
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return static_cast<int64_t>(ts.tv_sec) * 1000000000LL + ts.tv_nsec;
}

inline uint32_t argb(uint8_t a, uint8_t r, uint8_t g, uint8_t b) {
    return (static_cast<uint32_t>(a) << 24) |
           (static_cast<uint32_t>(r) << 16) |
           (static_cast<uint32_t>(g) << 8) |
           static_cast<uint32_t>(b);
}

void fillRect(uint32_t *fb, int w, int h, int rx, int ry, int rw, int rh, uint32_t col) {
    int x0 = std::max(0, rx);
    int y0 = std::max(0, ry);
    int x1 = std::min(w, rx + rw);
    int y1 = std::min(h, ry + rh);
    for (int y = y0; y < y1; ++y) {
        uint32_t *row = fb + y * w;
        for (int x = x0; x < x1; ++x) {
            row[x] = col;
        }
    }
}

void fillCircle(uint32_t *fb, int w, int h, float cx, float cy, float rad, uint32_t col) {
    int r = static_cast<int>(std::ceil(rad));
    int x0 = std::max(0, static_cast<int>(cx) - r);
    int y0 = std::max(0, static_cast<int>(cy) - r);
    int x1 = std::min(w - 1, static_cast<int>(cx) + r);
    int y1 = std::min(h - 1, static_cast<int>(cy) + r);
    float r2 = rad * rad;
    for (int y = y0; y <= y1; ++y) {
        float dy = (y + 0.5f) - cy;
        uint32_t *row = fb + y * w;
        for (int x = x0; x <= x1; ++x) {
            float dx = (x + 0.5f) - cx;
            if (dx * dx + dy * dy <= r2) {
                row[x] = col;
            }
        }
    }
}

void drawGlyph3x5(uint32_t *fb, int w, int h, int x, int y, int sc, char ch, uint32_t col) {
    uint16_t bits = 0;
    switch (ch) {
        case '1': bits = 0b010110010010111; break;
        case '2': bits = 0b111001111100111; break;
        case 'X': case 'x': bits = 0b101101010101101; break;
        default: return;
    }
    for (int row = 0; row < 5; ++row) {
        for (int c = 0; c < 3; ++c) {
            if ((bits >> ((4 - row) * 3 + (2 - c))) & 1) {
                fillRect(fb, w, h, x + c * sc, y + row * sc, sc, sc, col);
            }
        }
    }
}

struct ToneVoice {
    bool active = false;
    float phase = 0.0f;
    float freqHz = 440.0f;
    float remainSec = 0.0f;
    float totalSec = 0.1f;
};

void triggerTone(ToneVoice &v, float freqHz, float durSec) {
    v.active = true;
    v.phase = 0.0f;
    v.freqHz = freqHz;
    v.remainSec = durSec;
    v.totalSec = durSec;
}

void pumpAudio(ToneVoice &v) {
    size_t avail = of_game_audio_available_frames();
    if (avail < 256) return;
    static int16_t buf[1024 * 2];
    size_t frames = std::min<size_t>(512, avail);
    const float invSr = 1.0f / static_cast<float>(OF_GAME_AUDIO_SAMPLE_RATE);
    for (size_t i = 0; i < frames; ++i) {
        int16_t sample = 0;
        if (v.active && v.remainSec > 0.0f) {
            float env = v.remainSec / std::max(0.001f, v.totalSec);
            float wave = std::sin(v.phase * 6.2831853f);
            sample = static_cast<int16_t>(wave * env * 6500.0f);
            v.phase += v.freqHz * invSr;
            if (v.phase >= 1.0f) v.phase -= 1.0f;
            v.remainSec -= invSr;
            if (v.remainSec <= 0.0f) v.active = false;
        }
        buf[i * 2] = sample;
        buf[i * 2 + 1] = sample;
    }
    of_game_audio_write_s16(buf, frames);
}

struct TouchSlot {
    bool down = false;
    float x = 0.0f;
    float y = 0.0f;
};

} // namespace

int main(int /*argc*/, char ** /*argv*/) {
    if (!of_game_init()) {
        std::fprintf(stderr, "[starter-native-game] of_game_init failed\n");
        return 1;
    }
    of_game_set_immersive(true);

    const int fullW = of_game_width();
    const int fullH = of_game_height();
    bool lowResMode = false;
    of_game_set_render_size(fullW, fullH, false);

    int W = of_game_render_width();
    int H = of_game_render_height();

    TouchSlot touches[OF_GAME_MAX_TOUCH_SLOTS]{};
    float leftPadY = H * 0.5f;
    float rightPadY = H * 0.5f;

    float bx = W * 0.5f;
    float by = H * 0.5f;
    float bvx = 260.0f;
    float bvy = 145.0f;
    int leftScore = 0;
    int rightScore = 0;
    bool paused = false;
    ToneVoice voice;

    auto toggleRenderScale = [&]() {
        const float oldW = static_cast<float>(std::max(1, W));
        const float oldH = static_cast<float>(std::max(1, H));
        lowResMode = !lowResMode;
        if (lowResMode) {
            of_game_set_render_size(std::max(64, fullW / 2), std::max(32, fullH / 2), true);
        } else {
            of_game_set_render_size(fullW, fullH, false);
        }
        const int newW = of_game_render_width();
        const int newH = of_game_render_height();
        const float sx = static_cast<float>(newW) / oldW;
        const float sy = static_cast<float>(newH) / oldH;
        W = newW;
        H = newH;
        bx *= sx;
        by *= sy;
        bvx *= sx;
        bvy *= sy;
        leftPadY *= sy;
        rightPadY *= sy;
        for (uint32_t i = 0; i < OF_GAME_MAX_TOUCH_SLOTS; ++i) {
            touches[i].x *= sx;
            touches[i].y *= sy;
        }
        triggerTone(voice, lowResMode ? 720.0f : 480.0f, 0.06f);
    };

    int64_t prevNs = nowMonotonicNs();
    while (!of_game_should_quit()) {
        const int pillX = lowResMode ? 5 : 10;
        const int pillY = lowResMode ? 4 : 8;
        const int pillW = lowResMode ? 24 : 46;
        const int pillH = lowResMode ? 12 : 22;

        OfGameEvent ev{};
        while (of_game_poll_event(&ev)) {
            if (ev.type == OF_GAME_EVENT_SHUTDOWN || ev.type == OF_GAME_EVENT_NAVIGATE_BACK) {
                of_game_request_exit();
                goto done;
            } else if (ev.type == OF_GAME_EVENT_LIFECYCLE_SHOW) {
                paused = !ev.visible;
            } else if (ev.type == OF_GAME_EVENT_KEY) {
                if (ev.keyDown && std::strcmp(ev.keyName, "PEN_TIP") == 0) {
                    bvx *= 1.12f;
                    triggerTone(voice, 660.0f, 0.09f);
                } else if (ev.keyDown && std::strcmp(ev.keyName, "FUNC") == 0) {
                    paused = !paused;
                }
            } else if (ev.type == OF_GAME_EVENT_TOUCH && ev.pointerSlot < OF_GAME_MAX_TOUCH_SLOTS) {
                if (ev.touchPhase == OF_GAME_TOUCH_DOWN &&
                    ev.x >= static_cast<float>(pillX - 4) && ev.x <= static_cast<float>(pillX + pillW + 4) &&
                    ev.y >= static_cast<float>(pillY - 4) && ev.y <= static_cast<float>(pillY + pillH + 4)) {
                    toggleRenderScale();
                    continue;
                }
                auto &s = touches[ev.pointerSlot];
                s.down = (ev.touchPhase == OF_GAME_TOUCH_DOWN || ev.touchPhase == OF_GAME_TOUCH_MOVE);
                s.x = ev.x;
                s.y = ev.y;
            }
        }

        const float padH = std::max(lowResMode ? 22.0f : 44.0f, H * 0.28f);
        const float padW = lowResMode ? 6.0f : 12.0f;
        const float wallPadX = lowResMode ? 19.0f : 38.0f;
        const float paddleXMargin = lowResMode ? 10.0f : 20.0f;
        const float ballRadius = lowResMode ? 3.5f : 7.0f;
        const float touchRadius = lowResMode ? 6.0f : 12.0f;
        const float speedResetX = lowResMode ? 130.0f : 260.0f;
        const float speedResetY = lowResMode ? 60.0f : 120.0f;
        const float maxVx = lowResMode ? 260.0f : 520.0f;

        int64_t curNs = nowMonotonicNs();
        float dt = std::min(0.05f, std::max(0.001f, static_cast<float>(curNs - prevNs) / 1e9f));
        prevNs = curNs;

        if (!paused) {
            bool leftTouched = false;
            bool rightTouched = false;
            for (uint32_t i = 0; i < OF_GAME_MAX_TOUCH_SLOTS; ++i) {
                if (!touches[i].down) continue;
                if (touches[i].x < W * 0.5f) {
                    leftPadY = std::clamp(touches[i].y, padH * 0.5f + 4.0f, H - padH * 0.5f - 4.0f);
                    leftTouched = true;
                } else {
                    rightPadY = std::clamp(touches[i].y, padH * 0.5f + 4.0f, H - padH * 0.5f - 4.0f);
                    rightTouched = true;
                }
            }
            if (!leftTouched) {
                leftPadY += (by - leftPadY) * std::min(1.0f, dt * 4.2f);
            }
            if (!rightTouched) {
                rightPadY += (by - rightPadY) * std::min(1.0f, dt * 4.2f);
            }

            bx += bvx * dt;
            by += bvy * dt;

            const float marginY = lowResMode ? 5.0f : 10.0f;
            if (by < marginY) {
                by = marginY;
                bvy = std::abs(bvy);
                triggerTone(voice, 360.0f, 0.05f);
            } else if (by > H - marginY) {
                by = H - marginY;
                bvy = -std::abs(bvy);
                triggerTone(voice, 360.0f, 0.05f);
            }

            if (bx <= wallPadX && bvx < 0.0f && std::abs(by - leftPadY) <= padH * 0.5f + marginY) {
                bx = wallPadX;
                bvx = std::min(maxVx, std::abs(bvx) * 1.04f);
                bvy += (by - leftPadY) * 2.2f;
                triggerTone(voice, 540.0f, 0.08f);
            } else if (bx >= W - wallPadX && bvx > 0.0f && std::abs(by - rightPadY) <= padH * 0.5f + marginY) {
                bx = W - wallPadX;
                bvx = -std::min(maxVx, std::abs(bvx) * 1.04f);
                bvy += (by - rightPadY) * 2.2f;
                triggerTone(voice, 620.0f, 0.08f);
            } else if (bx < 0.0f) {
                rightScore++;
                bx = W * 0.5f;
                by = H * 0.5f;
                bvx = speedResetX;
                bvy = speedResetY;
                triggerTone(voice, 220.0f, 0.16f);
            } else if (bx > W) {
                leftScore++;
                bx = W * 0.5f;
                by = H * 0.5f;
                bvx = -speedResetX;
                bvy = -speedResetY;
                triggerTone(voice, 220.0f, 0.16f);
            }
        }

        pumpAudio(voice);

        uint32_t *fb = of_game_backbuffer_argb32();
        if (fb) {
            // Pure black background
            std::memset(fb, 0, static_cast<size_t>(W) * static_cast<size_t>(H) * 4u);

            // Center dashed divider & border lines
            const int stepY = lowResMode ? 9 : 18;
            const int dashH = lowResMode ? 5 : 10;
            const int dashW = lowResMode ? 2 : 4;
            for (int y = 4; y < H - 4; y += stepY) {
                fillRect(fb, W, H, W / 2 - dashW / 2, y, dashW, dashH, argb(255, 60, 72, 92));
            }
            fillRect(fb, W, H, 0, 0, W, 2, argb(255, 45, 55, 72));
            fillRect(fb, W, H, 0, H - 2, W, 2, argb(255, 45, 55, 72));

            // Paddles
            fillRect(fb, W, H, static_cast<int>(paddleXMargin), static_cast<int>(leftPadY - padH * 0.5f),
                     static_cast<int>(padW), static_cast<int>(padH), argb(255, 77, 166, 255));
            fillRect(fb, W, H, W - static_cast<int>(paddleXMargin) - static_cast<int>(padW),
                     static_cast<int>(rightPadY - padH * 0.5f),
                     static_cast<int>(padW), static_cast<int>(padH), argb(255, 255, 95, 109));

            // Ball
            fillCircle(fb, W, H, bx, by, ballRadius, argb(255, 100, 245, 210));

            // Active touch indicators (demonstrates 5-slot multi-touch)
            for (uint32_t i = 0; i < OF_GAME_MAX_TOUCH_SLOTS; ++i) {
                if (touches[i].down) {
                    fillCircle(fb, W, H, touches[i].x, touches[i].y, touchRadius, argb(255, 255, 214, 102));
                }
            }

            // Score pips near top center
            const int pipSz = lowResMode ? 4 : 8;
            const int pipStep = lowResMode ? 6 : 12;
            const int pipY = lowResMode ? 6 : 12;
            for (int i = 0; i < std::min(10, leftScore); ++i) {
                fillRect(fb, W, H, W / 2 - pipStep * 2 - i * pipStep, pipY, pipSz, pipSz, argb(255, 77, 166, 255));
            }
            for (int i = 0; i < std::min(10, rightScore); ++i) {
                fillRect(fb, W, H, W / 2 + pipStep + i * pipStep, pipY, pipSz, pipSz, argb(255, 255, 95, 109));
            }

            // Top-left [1X] / [2X] render scale pill
            fillRect(fb, W, H, pillX, pillY, pillW, pillH,
                     lowResMode ? argb(255, 42, 118, 86) : argb(255, 46, 56, 78));
            const int gSc = lowResMode ? 1 : 2;
            const int gx = pillX + (pillW - 8 * gSc) / 2;
            const int gy = pillY + (pillH - 5 * gSc) / 2;
            drawGlyph3x5(fb, W, H, gx, gy, gSc, lowResMode ? '2' : '1', argb(255, 240, 246, 255));
            drawGlyph3x5(fb, W, H, gx + 4 * gSc, gy, gSc, 'X', argb(255, 240, 246, 255));

            of_game_present_software();
        }

        usleep(15000);
    }

done:
    of_game_shutdown();
    return 0;
}
