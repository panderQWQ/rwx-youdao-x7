#!/usr/bin/env python3
"""打包 RWX 伪桌面（jvmhost）AMR：C 主机 + jre + Java classes，appid 复用检测用的测试 id。"""
import os, json, hashlib, zipfile, shutil, subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPID = "8001891010070006"
APP_NAME = "铁锈战争"
VERSION = "0.1.0"
STAGE = os.path.join(ROOT, "build", "jvmhost_amr")
OUT = os.path.join(ROOT, "dist", "rwx_jvm_v%s.amr" % VERSION)

def main():
    if os.path.isdir(STAGE):
        shutil.rmtree(STAGE)
    os.makedirs(os.path.join(STAGE, "of_game", "bin"), exist_ok=True)
    share = os.path.join(STAGE, "of_game", "share")
    os.makedirs(share, exist_ok=True)

    shutil.copy2(os.path.join(ROOT, "tools", "jvmhost", "game_arm64"),
                 os.path.join(STAGE, "of_game", "bin", "game_arm64"))
    # java classes
    shutil.copytree(os.path.join(ROOT, "tools", "jvmhost", "java"), os.path.join(share, "java"))
    # jre (jlink-trimmed)
    shutil.copytree(os.path.join(ROOT, "tools", "jdk", "jre-pen"), os.path.join(share, "jre"),
                    symlinks=True)
    # fonts + fontconfig
    shutil.copytree(os.path.join(ROOT, "tools", "fontcfg"), os.path.join(share, "fonts"))
    shutil.copy2(os.path.join(ROOT, "cache", "rwx_full", "assets", "font", "DroidSansFallback.ttf"),
                 os.path.join(share, "fonts", "DroidSansFallback.ttf"))
    shutil.copy2(os.path.join(ROOT, "cache", "rwx_full", "assets", "font", "Roboto-Regular.ttf"),
                 os.path.join(share, "fonts", "Roboto-Regular.ttf"))
    # libfontconfig
    os.makedirs(os.path.join(share, "lib"), exist_ok=True)
    shutil.copy2(os.path.join(ROOT, "tools", "jvmhost", "libfontconfig.so.1"),
                 os.path.join(share, "lib", "libfontconfig.so.1"))

    # stubs for the guard page
    for fname, src in (("app.js.bin", os.path.join(ROOT, "build", "amr_stage", "app.js.bin")),
                       ("index.js.bin", os.path.join(ROOT, "build", "amr_stage", "index.js.bin"))):
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(STAGE, fname))
    shutil.copy2(os.path.join(ROOT, "build", "amr_stage", "app_icon.png"),
                 os.path.join(STAGE, "app_icon.png"))

    cert = {}
    for root, _, files in os.walk(STAGE):
        for fn in sorted(files):
            fp = os.path.join(root, fn)
            rel = os.path.relpath(fp, STAGE).replace(os.sep, "/")
            if rel == "manifest.json":
                continue
            data = open(fp, "rb").read()
            cert[rel] = {"size": len(data), "md5": hashlib.md5(data).hexdigest()}
    manifest = {
        "appName": APP_NAME, "appid": APPID, "version": VERSION, "icon": "app_icon.png",
        "openfalcon": {"runtime": "native-game-v1", "minApiLevel": 3, "immersive": True,
                       "requires": ["gpu.gles2", "runtime.native_game.v1", "input.multitouch", "game.immersive"]},
        "cert": cert,
    }
    with open(os.path.join(STAGE, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
    with zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as z:
        for root, _, files in os.walk(STAGE):
            for fn in sorted(files):
                fp = os.path.join(root, fn)
                z.write(fp, os.path.relpath(fp, STAGE))
    print("packaged", OUT, os.path.getsize(OUT), "bytes")

if __name__ == "__main__":
    main()
