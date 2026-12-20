<template>
  <div class="root">
    <canvas
      ref="canvas"
      class="stage"
      :width="screenW"
      :height="screenH"
      :style="canvasStyle"
      @touchstart="onTouchStart"
      @touchmove="onTouchMove"
      @touchend="onTouchEnd"
      @touchcancel="onTouchCancel"
    />
  </div>
</template>

<script lang="ts">
import type { Canvas2DContext } from "@openfalcon/types";
import {
  createGameLoop,
  createMultiTouchState,
  createVirtualButton,
  createVirtualDpad,
  getRuntimeInfo,
  onGameKey,
  playRetroTone,
  setGameImmersiveMode,
  type GameLoopController,
} from "@openfalcon/sdk";

interface Star {
  x: number;
  y: number;
  speed: number;
  size: number;
}

interface Bullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface Enemy {
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  r: number;
  phase: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

export default {
  name: "Starter2DGamePage",
  data() {
    const info = getRuntimeInfo();
    const w = Math.max(320, info.screenWidth || 800);
    const h = Math.max(120, info.screenHeight || 254);
    return {
      screenW: w,
      screenH: h,
    };
  },
  computed: {
    canvasStyle() {
      const self = this as any;
      return {
        width: self.screenW + "px",
        height: self.screenH + "px",
        backgroundColor: "#000000",
      };
    },
  },
  mounted() {
    const self = this as any;
    const canvas = self.$refs.canvas;
    if (!canvas || typeof canvas.getContext !== "function") return;
    const ctx = canvas.getContext("2d") as Canvas2DContext | null;
    if (!ctx) return;

    setGameImmersiveMode(true);
    const W: number = self.screenW;
    const H: number = self.screenH;
    const scale = Math.max(0.65, H / 254);

    const touchState = createMultiTouchState();
    const dpad = createVirtualDpad({
      cx: Math.round(68 * scale),
      cy: Math.round(H - 64 * scale),
      radius: Math.round(42 * scale),
    });
    const fireBtn = createVirtualButton({
      cx: Math.round(W - 64 * scale),
      cy: Math.round(H - 60 * scale),
      radius: Math.round(34 * scale),
      label: "FIRE",
    });

    const keyHeld: Record<string, boolean> = {};
    const unsubKey = onGameKey((ev) => {
      keyHeld[ev.key] = ev.down;
      if (ev.down && ev.key === "BACK") {
        if (loop.isPaused()) loop.resume();
        else loop.pause();
      }
    });

    self._touchState = touchState;
    self._unsubKey = unsubKey;

    const stars: Star[] = [];
    for (let i = 0; i < 42; i++) {
      stars.push({
        x: Math.random() * W,
        y: Math.random() * H,
        speed: 35 + Math.random() * 140,
        size: Math.random() > 0.75 ? 2 : 1,
      });
    }

    const player = {
      x: Math.round(W * 0.24),
      y: Math.round(H * 0.5),
      hp: 3,
      invuln: 0,
      cooldown: 0,
    };
    const bullets: Bullet[] = [];
    const enemies: Enemy[] = [];
    const particles: Particle[] = [];
    let score = 0;
    let spawnTimer = 0.4;
    let gameOver = false;
    let fpsLabel = 60;

    const spawnBurst = (x: number, y: number, color: string, count: number) => {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 130;
        particles.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0.35 + Math.random() * 0.25,
          maxLife: 0.6,
          color,
        });
      }
    };

    const resetGame = () => {
      player.x = Math.round(W * 0.24);
      player.y = Math.round(H * 0.5);
      player.hp = 3;
      player.invuln = 1.0;
      player.cooldown = 0;
      bullets.length = 0;
      enemies.length = 0;
      particles.length = 0;
      score = 0;
      spawnTimer = 0.5;
      gameOver = false;
      playRetroTone("coin");
    };

    const loop: GameLoopController = createGameLoop({
      fixedDt: 1 / 60,
      onFps(fps) {
        fpsLabel = fps;
      },
      update(dt) {
        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          s.x -= s.speed * dt;
          if (s.x < 0) {
            s.x = W;
            s.y = Math.random() * H;
          }
        }

        const stick = dpad.update(touchState);
        const fire = fireBtn.update(touchState);

        if (gameOver) {
          if (fire.justPressed || keyHeld.PEN_TIP) {
            resetGame();
          }
          return;
        }

        let vx = stick.dx;
        let vy = stick.dy;
        if (keyHeld.LEFT) vx -= 1;
        if (keyHeld.RIGHT) vx += 1;
        if (keyHeld.UP) vy -= 1;
        if (keyHeld.DOWN) vy += 1;

        const speed = 220 * scale;
        player.x = Math.max(24, Math.min(W - 40, player.x + vx * speed * dt));
        player.y = Math.max(24, Math.min(H - 22, player.y + vy * speed * dt));
        if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
        if (player.cooldown > 0) player.cooldown = Math.max(0, player.cooldown - dt);

        if ((fire.pressed || keyHeld.PEN_TIP || keyHeld.PEN_BTN) && player.cooldown <= 0) {
          player.cooldown = 0.14;
          bullets.push({ x: player.x + 16, y: player.y, vx: 520, vy: 0 });
          playRetroTone("shoot");
        }

        spawnTimer -= dt;
        if (spawnTimer <= 0 && enemies.length < 18) {
          spawnTimer = Math.max(0.28, 0.85 - Math.min(0.5, score * 0.002));
          const r = (10 + Math.random() * 6) * scale;
          enemies.push({
            x: W + r,
            y: 26 + Math.random() * Math.max(40, H - 52),
            vx: -(100 + Math.random() * 90 + Math.min(80, score * 0.15)),
            vy: (Math.random() - 0.5) * 45,
            hp: 1,
            r,
            phase: Math.random() * Math.PI * 2,
          });
        }

        for (let i = bullets.length - 1; i >= 0; i--) {
          const b = bullets[i];
          b.x += b.vx * dt;
          b.y += b.vy * dt;
          if (b.x > W + 20) bullets.splice(i, 1);
        }

        for (let i = enemies.length - 1; i >= 0; i--) {
          const e = enemies[i];
          e.phase += dt * 4;
          e.x += e.vx * dt;
          e.y += Math.sin(e.phase) * 38 * dt;
          if (e.x < -e.r * 2) {
            enemies.splice(i, 1);
            continue;
          }

          let destroyed = false;
          for (let j = bullets.length - 1; j >= 0; j--) {
            const b = bullets[j];
            if (Math.hypot(b.x - e.x, b.y - e.y) <= e.r + 6) {
              bullets.splice(j, 1);
              enemies.splice(i, 1);
              score += 10;
              spawnBurst(e.x, e.y, "#52E5FF", 8);
              playRetroTone("hit");
              destroyed = true;
              break;
            }
          }
          if (destroyed) continue;

          if (player.invuln <= 0 && Math.hypot(player.x - e.x, player.y - e.y) <= e.r + 12 * scale) {
            enemies.splice(i, 1);
            player.hp -= 1;
            player.invuln = 1.2;
            spawnBurst(player.x, player.y, "#FF5F6D", 14);
            playRetroTone("explode");
            if (player.hp <= 0) {
              gameOver = true;
            }
          }
        }

        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.life -= dt;
          if (p.life <= 0) particles.splice(i, 1);
        }
      },
      render() {
        // Pure black background optimized for pen strip displays
        ctx.fillStyle = "#000000";
        ctx.fillRect(0, 0, W, H);

        for (let i = 0; i < stars.length; i++) {
          const s = stars[i];
          ctx.fillStyle = s.size > 1 ? "rgba(180,225,255,0.85)" : "rgba(255,255,255,0.45)";
          ctx.fillRect(s.x, s.y, s.size, s.size);
        }

        for (let i = 0; i < bullets.length; i++) {
          const b = bullets[i];
          ctx.fillStyle = "#48F0FF";
          ctx.fillRect(b.x - 6, b.y - 2, 12, 4);
        }

        for (let i = 0; i < enemies.length; i++) {
          const e = enemies[i];
          ctx.fillStyle = "#FF5F6D";
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = "#FFC371";
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
        }
        ctx.globalAlpha = 1;

        // Player neon delta ship
        if (!gameOver && (player.invuln <= 0 || Math.floor(player.invuln * 12) % 2 === 0)) {
          ctx.fillStyle = "#4DA6FF";
          ctx.beginPath();
          ctx.moveTo(player.x + 15 * scale, player.y);
          ctx.lineTo(player.x - 11 * scale, player.y - 9 * scale);
          ctx.lineTo(player.x - 7 * scale, player.y);
          ctx.lineTo(player.x - 11 * scale, player.y + 9 * scale);
          ctx.closePath();
          ctx.fill();
        }

        // Top minimal HUD
        ctx.fillStyle = "#FFFFFF";
        ctx.font = "bold 13px sans-serif";
        ctx.textAlign = "left";
        ctx.fillText("SCORE " + score + "   HP " + Math.max(0, player.hp), 14, 18);
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(255,255,255,0.65)";
        ctx.fillText(W + "x" + H + " · " + fpsLabel + " FPS", W - 14, 18);

        dpad.draw(ctx);
        fireBtn.draw(ctx);

        if (gameOver) {
          ctx.fillStyle = "rgba(0,0,0,0.68)";
          ctx.fillRect(0, 0, W, H);
          ctx.fillStyle = "#FF5F6D";
          ctx.font = "bold 24px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("GAME OVER · SCORE " + score, W / 2, H / 2 - 6);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "14px sans-serif";
          ctx.fillText("Tap FIRE to Restart", W / 2, H / 2 + 20);
        }
      },
    });

    self._loop = loop;
    loop.start();
  },
  beforeDestroy() {
    const self = this as any;
    if (self._loop) self._loop.stop();
    if (self._unsubKey) self._unsubKey();
    setGameImmersiveMode(false);
  },
  methods: {
    onTouchStart(ev: any) {
      const self = this as any;
      if (self._touchState) self._touchState.handleEvent("touchstart", ev);
    },
    onTouchMove(ev: any) {
      const self = this as any;
      if (self._touchState) self._touchState.handleEvent("touchmove", ev);
    },
    onTouchEnd(ev: any) {
      const self = this as any;
      if (self._touchState) self._touchState.handleEvent("touchend", ev);
    },
    onTouchCancel(ev: any) {
      const self = this as any;
      if (self._touchState) self._touchState.handleEvent("touchcancel", ev);
    },
  },
};
</script>

<style>
.root {
  width: 100%;
  height: 100%;
  background-color: #000000;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
}
.stage {
  background-color: #000000;
}
</style>
