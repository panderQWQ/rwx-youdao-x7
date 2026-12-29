#!/usr/bin/env python3
"""打包 arm32（CV1826 / X5 / X6 Pro Gen1，glibc 2.23）版 RWX AMR。

和 aarch64 启动器版同一套 jvmhost 结构，只是所有二进制、class、skiko、JRE 都换成 arm32：
  of_game/bin/game_arm32          jvmhost 启动器（armv7，GLIBC<=2.17）
  of_game/share/jre               Zulu 17 aarch32hf（libjvm 的 GLIBC_2.27 log2f 已打补丁）
  of_game/share/libs/*.jar        JVM17 (major 61) 的 RWX 模块 + 依赖 jar
  of_game/share/desktop           原版 desktop classes（JVM17）
  of_game/share/classes           penprobe（JVM17）+ android shim + gles 类
  of_game/share/lib/libskiko-linux-arm32.so  + libX11/libGL 桩 + libfontconfig/icu/freetype/png/zlib/stdcc++
  of_game/share/assets, fonts
manifest 去掉了 "gpu.gles2"（CV1826 没 GPU，带这个会被宿主拦在能力提示页）。

输入都从 rwx-port 的 JVM17 构建（cache/rwx_full_17）与 _work/noof 的 arm32 产物取，可用环境变量覆盖。
"""
import os, json, hashlib, zipfile, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))   # noof_branch
MINI = os.path.dirname(os.path.dirname(ROOT))                        # .../miniapp
NOOF = os.environ.get("NOOF_DIR", os.path.join(MINI, "_work", "noof"))
PORT = os.environ.get("RWX_PORT", os.path.join(MINI, "rwx-port"))
J17 = os.path.join(PORT, "cache", "rwx_full_17")

APPID = "8001891010070006"
APP_NAME = "铁锈战争"
VERSION = os.environ.get("ARM32_VERSION", "0.0.14")
STAGE = os.path.join(ROOT, "build", "skia_arm32")
OUT = os.path.join(ROOT, "dist", "rwx_arm32_v%s.amr" % VERSION)

# 运行时需要的 armhf 动态库（Xenial glibc2.23 那套 + 自己编的 libstdc++6）
RT_LIBS = [
    "libfontconfig.so.1", "libfontconfig.so.1.9.0",
    "libexpat.so.1", "libexpat.so.1.6.0",
    "libfreetype.so.6", "libfreetype.so.6.12.1",
    "libicudata.so.55", "libicudata.so.55.1",
    "libicui18n.so.55", "libicui18n.so.55.1",
    "libicuuc.so.55", "libicuuc.so.55.1",
    "libpng12.so.0", "libpng12.so.0.54.0",
    "libz.so.1", "libz.so.1.2.8",
    "libstdc++.so.6", "libstdc++.so.6.0.21",
]


def main():
    if os.path.isdir(STAGE):
        shutil.rmtree(STAGE)
    binDir = os.path.join(STAGE, "of_game", "bin")
    share = os.path.join(STAGE, "of_game", "share")
    libDir = os.path.join(share, "lib")
    libsDir = os.path.join(share, "libs")
    for d in (binDir, share, libDir, libsDir):
        os.makedirs(d, exist_ok=True)

    launcher = os.path.join(ROOT, "tools", "penhost", "launcher_arm32")
    shutil.copy2(launcher, os.path.join(binDir, "game_arm32"))
    os.chmod(os.path.join(binDir, "game_arm32"), 0o755)

    # Java 类：penprobe（JVM17）+ android shim（JVM17）+ gles Kotlin（JVM17）
    shutil.copytree(os.path.join(PORT, "tools", "penprobe", "classes"), os.path.join(share, "classes"))
    for extra in (os.path.join(NOOF, "gles17"), os.path.join(NOOF, "gles17k")):
        if os.path.isdir(extra):
            shutil.copytree(extra, os.path.join(share, "classes"), dirs_exist_ok=True)

    # desktop classes（JVM17）
    desk = os.path.join(share, "desktop")
    os.makedirs(desk, exist_ok=True)
    for sub in ("kotlin/main", "java/main"):
        src = os.path.join(J17, "desktop", "build", "classes", sub)
        if os.path.isdir(src):
            shutil.copytree(src, desk, dirs_exist_ok=True)

    # 依赖 jar：desktop_cp.txt 指到 JVM17 的模块 jar；skiko 用 arm32 版（OsArch 打过补丁）
    chosen = {}
    for line in open(os.path.join(PORT, "tools", "desktop_cp.txt"), encoding="utf-8"):
        f = line.strip()
        if not f:
            continue
        f = f.replace(os.path.join(PORT, "cache", "rwx_full"), J17)
        if not os.path.isfile(f):
            continue
        base = os.path.basename(f)
        if base.startswith("skiko-awt-runtime-"):
            continue                      # aarch64 的 native 包，不要
        if base == "skiko-awt-0.150.1.jar":
            f = os.path.join(NOOF, "arm32jar", "skiko-awt-arm32-0.150.1.jar")
            base = "skiko-awt-0.150.1.jar"
        if base not in chosen or os.path.getsize(f) > os.path.getsize(chosen[base]):
            chosen[base] = f
    for base, f in chosen.items():
        shutil.copy2(f, os.path.join(libsDir, base))
    print("jars:", len(chosen))

    # 原生库：skiko arm32 + X11/GL 桩 + 依赖库
    shutil.copy2(os.path.join(ROOT, "tools", "skiko_arm32", "libskiko-linux-arm32.so"),
                 os.path.join(libDir, "libskiko-linux-arm32.so"))
    for n in ("libX11.so.6", "libGL.so.1"):
        src = os.path.join(NOOF, "arm32stubs", n)
        if os.path.isfile(src):
            shutil.copy2(src, os.path.join(libDir, n))
    rt = os.path.join(NOOF, "x5dev", "arm32rt")
    stdc = os.path.join(NOOF, "x5dev", "stdc6_x", "usr", "lib", "arm-linux-gnueabihf")
    for n in RT_LIBS:
        for base in (os.path.join(rt, "usr", "lib", "arm-linux-gnueabihf"),
                     os.path.join(rt, "lib", "arm-linux-gnueabihf"), stdc):
            p = os.path.join(base, n)
            if os.path.exists(p):
                if not os.path.exists(os.path.join(libDir, n)):
                    shutil.copy2(p, os.path.join(libDir, n), follow_symlinks=True)
                break
    print("libs:", len(os.listdir(libDir)))

    # 内嵌 JRE（Zulu17 aarch32hf，libjvm 已打 GLIBC_2.27 补丁）
    jreSrc = os.path.join(NOOF, "jre17arm", "zulu17.62.17-ca-jre17.0.17-c2-linux_aarch32hf")
    shutil.copytree(jreSrc, os.path.join(share, "jre"), symlinks=True)

    # assets + 字体
    shutil.copytree(os.path.join(J17, "assets"), os.path.join(share, "assets"))
    fonts = os.path.join(share, "fonts")
    os.makedirs(fonts, exist_ok=True)
    for fn in ("DroidSansFallback.ttf", "Roboto-Regular.ttf"):
        shutil.copy2(os.path.join(J17, "assets", "font", fn), os.path.join(fonts, fn))

    # 图标与守卫页（沿用 aarch64 版的）
    stage_src = os.path.join(PORT, "build", "amr_stage")
    for fn in ("app.js.bin", "index.js.bin", "app_icon.png"):
        p = os.path.join(stage_src, fn)
        if os.path.isfile(p):
            shutil.copy2(p, os.path.join(STAGE, fn))

    # 0 字节文件补 1 字节（amr 安装器对 0 字节 entry 会 inflate 失败）
    for root, _, files in os.walk(STAGE):
        for fn in files:
            fp = os.path.join(root, fn)
            try:
                if os.path.getsize(fp) == 0:
                    open(fp, "wb").write(b"\n")
            except OSError:
                pass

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
                       # 没有 gpu.gles2：CV1826 没 GPU，带这个会被宿主挡在能力提示页
                       "requires": ["runtime.native_game.v1", "input.multitouch", "game.immersive"]},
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
