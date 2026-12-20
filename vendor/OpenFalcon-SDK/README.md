# OpenFalcon SDK

Official TypeScript SDK, Material 3 Pure-Black (`#000000`) Strip-UI component library, Vite `.vue` SFC compiler, dual-entry `.amr` packager, Browser Strip Simulator (`falcon dev --web`), and multi-device ADB deployment CLI for [OpenFalcon](https://github.com/POSC-PMC/OpenFalcon) & [OpenPenOS](https://github.com/POSC-PMC/OpenPenOS).

- **Documentation (Simplified Chinese VitePress)**: [`docs/`](./docs/index.md) · Online GitHub Pages (`https://posc-pmc.github.io/OpenFalcon-SDK/`)
- **AI Skill & `llms.txt`**: [`skills/openfalcon-app/SKILL.md`](./skills/openfalcon-app/SKILL.md) (`npx skills add POSC-PMC/OpenFalcon-SDK`) & `/llms-full.txt`

## Workspace Packages

| Package | Description |
| :--- | :--- |
| `@openfalcon/types` | TypeScript declarations for OpenFalcon runtime capabilities (API Level 3, including `runtime.native_game.v1`, `gpu.gles2`, `gfx.2d_accel`, `audio.sfx`, `input.multitouch`), permissions (`dev.inspector`, `pm.install`, `shell.exec`), virtual URIs (`app://`, `data://`, `tmp://`, `shared://`, `storage://`, `grant://`), intents, SQLite, Canvas 2D batching, and `manifest.json` v3 schema. |
| `@openfalcon/sdk` | Runtime SDK: `fs`, `kv` & `definePageState`, `net` (`fetchSSE`, `httpStream`, `downloadToFile`, `AbortSignal`), `intent`, `sqlite`, `zip`, `crypto`, `clipboard`, `events`, `device`, `dev` (`inspectAppDom`, `captureViewport`, `validateStripCss`, `execShell`), and `@openfalcon/sdk/game` (`createGameLoop`, `playRetroTone`, `createSoundPool`, `createMultiTouchState`, `createVirtualDpad`/`Button`, `onGameKey`, `createSpriteSheet`, `blitRgbaFramebuffer`). Also ships single-header C/C++ `native/include/openfalcon_game.h` (`native-game-v1`) + `native/compat/glibc_229_compat.cpp`. |
| `@openfalcon/ui` | 19 Material Design 3 Pure-Black (`#000000`) strip-display components (`MdScaffold`, `MdNavRail`, `MdTopAppBar`, `MdCard`, `MdButton`, `MdIconButton`, `MdChip`, `MdSwitch`, `MdListItem`, `MdLinearProgress`, `MdDivider`, `MdScroller`, `MdIcon`, `MdTextField`, `MdPromptBar`, `MdCodeView`, `MdDialog`, `MdBadge`, `MdEmptyState`) powered by HCT dynamic colors & `240spx`. |
| `@openfalcon/vite-plugin` | Compiles `.vue` SFCs, lints Strip-CSS, auto-bundles Google Material Symbols into `assets/md-icons/`, tree-shakes HCT color math, compiles `of_app/*.js` to QuickJS `BC_VERSION=5` `.js.bin` (`qjs-bc5.wasm`) when `openSource` is `false`, injects `BC_VERSION=1` stock fallback stubs, and packs POSIX `.amr` archives. |
| `@openfalcon/cli` (`falcon`) | Cross-platform (Windows / macOS / Linux) CLI: `falcon create` (`app`, `2d-game`, `native-game`, `launcher`, `sysui`), `falcon dev --web` (zero-C++ Browser Strip Simulator across `r3`/`x5`/`x3s`/`p5`/`x6pro_cv1826`/`x6pro`/`x7pro`), `falcon dev --adb` (live device hot-reload), `falcon build`, `falcon verify` (offline `.amr` & `of_game/bin/game_*` ELF verifier), `falcon run`, `falcon logs`, and `falcon doctor`. |

## Quick Start (Windows / macOS / Linux)

```bash
# 1. Install dependencies & build SDK packages
pnpm install
pnpm build

# 2. Diagnose environment (Node >= 20, WASM BC5 compiler, Resvg, ADB, device slot)
node packages/cli/bin/falcon.js doctor

# 3. Create or run the interactive starter template in Browser Strip Simulator
npx falcon dev --web --cwd templates/starter-strip-app --profile p5

# 4. Build & offline verify .amr package
npx falcon build --cwd templates/starter-strip-app
npx falcon verify --cwd templates/starter-strip-app

# 5. Deploy & launch on an ADB-connected pen + view logs
npx falcon run --cwd templates/starter-strip-app
npx falcon logs --tail 50
```

## Documentation & Tests

```bash
pnpm test        # Cross-platform Win32 path, SFC, BC5 WASM & verify-amr unit tests
pnpm docs:dev    # Start VitePress docs locally (auto-generates llms.txt & llms-full.txt)
pnpm docs:build  # Production build into docs/.vitepress/dist
```

## License

MIT License.
