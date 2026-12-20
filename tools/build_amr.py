#!/usr/bin/env python3
"""Build RWX-pen .amr: compiles host+x64+aarch64 binaries, generates QR stub, manifest with cert."""
import os, sys, json, zipfile, hashlib, subprocess, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SDK = os.path.join(ROOT, "vendor", "OpenFalcon-SDK")
INC = os.path.join(SDK, "native", "include")
STUB = os.path.join(SDK, "packages", "vite-plugin", "src", "stub-bc-v1.ts")

APPID = "8001891010070006"
APP_NAME = "铁锈战争"
VERSION = "0.1.0"

def run(cmd, **kw):
    print("+", " ".join(cmd) if isinstance(cmd, list) else cmd)
    subprocess.run(cmd, check=True, **kw)

def main():
    build = os.path.join(ROOT, "build")
    amr_stage = os.path.join(build, "amr_stage")
    out_amr = os.path.join(ROOT, "dist", f"rwx_v{VERSION}.amr")
    os.makedirs(os.path.join(amr_stage, "of_game", "bin"), exist_ok=True)
    os.makedirs(os.path.dirname(out_amr), exist_ok=True)

    # 1. host x64 build
    run(["gcc", "-std=c11", "-O2", "-I", os.path.join(ROOT, "src"), "-I", INC,
         os.path.join(ROOT, "src", "main.c"), os.path.join(ROOT, "src", "game.c"),
         os.path.join(ROOT, "src", "gfx.c"),
         "-o", os.path.join(build, "game_host"), "-lm"])
    shutil.copy2(os.path.join(build, "game_host"), os.path.join(amr_stage, "of_game", "bin", "game_x64"))

    # 2. aarch64 build (static)
    run(["aarch64-linux-gnu-gcc", "-std=c11", "-O2", "-static",
         "-I", os.path.join(ROOT, "src"), "-I", INC,
         os.path.join(ROOT, "src", "main.c"), os.path.join(ROOT, "src", "game.c"),
         os.path.join(ROOT, "src", "gfx.c"),
         "-o", os.path.join(amr_stage, "of_game", "bin", "game_arm64"), "-lm", "-lpthread"])

    # 3. QR stubs via node (uses TS encoder directly)
    for fname, script in [("app.js.bin", "app"), ("index.js.bin", "idx")]:
        code = f"""
import * as m from {json.dumps('file://' + STUB)};
import fs from 'node:fs';
const enc = m.encodeQuickJsV1EvalModule;
const a = enc('app.js', m.buildStockFallbackAppScript({json.dumps(APP_NAME)}));
const i = enc('index.js', m.buildStockFallbackIndexScript());
fs.writeFileSync({json.dumps(os.path.join(amr_stage, 'app.js.bin'))}, a);
fs.writeFileSync({json.dumps(os.path.join(amr_stage, 'index.js.bin'))}, i);
console.log('stubs', a.length, i.length);
"""
        run(["node", "--experimental-strip-types", "--input-type=module", "-e", code])

    # 3b. app icon: original RWX launcher icon (android mipmap-xxxhdpi/ic_launcher.png)
    try:
        from PIL import Image
        src = "/home/pyx20130316/Desktop/AIworking/rusted-warfare/icon.png"  # 用户指定：同 rwx.desktop 的 Icon=
        im = Image.open(src).convert("RGBA").resize((128, 128), Image.LANCZOS)
        im.save(os.path.join(amr_stage, "app_icon.png"))
    except Exception as e:
        print("[warn] icon:", e)

    # 4. manifest with cert
    cert = {}
    for root, _, files in os.walk(amr_stage):
        for fn in sorted(files):
            fp = os.path.join(root, fn)
            rel = os.path.relpath(fp, amr_stage).replace(os.sep, "/")
            if rel == "manifest.json":
                continue
            data = open(fp, "rb").read()
            cert[rel] = {"size": len(data), "md5": hashlib.md5(data).hexdigest()}

    manifest = {
        "appName": APP_NAME,
        "appid": APPID,
        "version": VERSION,
        "icon": "app_icon.png",
        "openfalcon": {
            "runtime": "native-game-v1",
            "minApiLevel": 3,
            "immersive": True,
            "requires": ["gpu.gles2", "runtime.native_game.v1", "input.multitouch", "game.immersive"]
        },
        "cert": cert,
    }
    with open(os.path.join(amr_stage, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # 5. zip
    with zipfile.ZipFile(out_amr, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for root, _, files in os.walk(amr_stage):
            for fn in sorted(files):
                fp = os.path.join(root, fn)
                z.write(fp, os.path.relpath(fp, amr_stage))
    print("packaged", out_amr, os.path.getsize(out_amr), "bytes")

if __name__ == "__main__":
    main()
