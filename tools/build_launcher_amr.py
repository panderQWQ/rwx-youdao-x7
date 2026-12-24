#!/usr/bin/env python3
"""打包「笔上跑原版 desktop/Skia 版 RWX」的 AMR：
   C 主机 jvmhost + jre-pen + desktop(Skia) classes + 依赖 jar + 游戏 assets + skiko 桩库。
   与 C 版用同一个 appid（装了就顶上）。"""
import os, json, hashlib, zipfile, shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APPID = "8001891010070006"
APP_NAME = "铁锈战争"
VERSION = "0.0.13"
STAGE = os.path.join(ROOT, "build", "skia_amr")
OUT = os.path.join(ROOT, "dist", "rwx_launcher_v%s.amr" % VERSION)

DESKTOP_ENTRY = "/home/pyx20130316/Desktop/rwx.desktop"


def icon_from_desktop_entry():
    """按 rwx.desktop 的 Icon= 重新生成 128x128 的 app_icon.png（用户指定用这个图标）。"""
    try:
        from PIL import Image
        src = None
        for line in open(DESKTOP_ENTRY, encoding="utf-8"):
            if line.startswith("Icon="):
                src = line.split("=", 1)[1].strip()
                break
        if not src or not os.path.isfile(src):
            print("[warn] desktop icon missing:", src)
            return
        Image.open(src).convert("RGBA").resize((128, 128), Image.LANCZOS).save(
            os.path.join(ROOT, "build", "amr_stage", "app_icon.png"))
        print("icon <-", src)
    except Exception as e:
        print("[warn] icon:", e)


def main():
    icon_from_desktop_entry()
    if os.path.isdir(STAGE):
        shutil.rmtree(STAGE)
    binDir = os.path.join(STAGE, "of_game", "bin")
    share = os.path.join(STAGE, "of_game", "share")
    os.makedirs(binDir, exist_ok=True)
    os.makedirs(share, exist_ok=True)

    # GPU 版 host（-DOF_GAME_ENABLE_EGL）：of_game_init_gl_headless(ES2) 起 Mali 上下文；
    # 起不来时内部会退回 raster，不影响功能。
    shutil.copy2(os.path.join(ROOT, "build", "game_arm64_launcher"),
                 os.path.join(binDir, "game_arm64"))

    # Java 侧：probe + ofd.Main + desktop jar/classes + 依赖 jar
    shutil.copytree(os.path.join(ROOT, "tools", "penprobe", "classes"), os.path.join(share, "classes"))
    # GLES 后端：android shim + gles Kotlin 类 + JNI 库（RWX_GLES=1 时用）
    glesK = os.path.join(ROOT, "gles", "build", "kclasses")
    if os.path.isdir(glesK):
        shutil.copytree(glesK, os.path.join(share, "classes"), dirs_exist_ok=True)
    # android.* shim（GLES20/GLUtils/Matrix/Bitmap/Log 等）在 gles/build/classes
    glesShim = os.path.join(ROOT, "gles", "build", "classes")
    if os.path.isdir(glesShim):
        shutil.copytree(glesShim, os.path.join(share, "classes"), dirs_exist_ok=True)
    _glesLibDir = os.path.join(share, "lib")
    os.makedirs(_glesLibDir, exist_ok=True)
    glesJni = os.path.join(ROOT, "gles", "build", "libgles_jni.so")
    if os.path.exists(glesJni):
        shutil.copy2(glesJni, os.path.join(_glesLibDir, "libgles_jni.so"))
    shutil.copytree(os.path.join(ROOT, "cache", "rwx_full", "desktop", "build", "classes", "kotlin", "main"),
                    os.path.join(share, "desktop"))
    javaMain = os.path.join(ROOT, "cache", "rwx_full", "desktop", "build", "classes", "java", "main")
    if os.path.isdir(javaMain):
        shutil.copytree(javaMain, os.path.join(share, "desktop"), dirs_exist_ok=True)

    libs = os.path.join(share, "libs")
    os.makedirs(libs, exist_ok=True)
    # 同名 jar 只保留最大的那个：desktop_cp.txt 里 androidx 与 org.jetbrains.compose
    # 各有一份 runtime-saveable-desktop，按行序拷会拷到 4KB 的空壳（class 缺失 → NoClassDefFoundError）。
    chosen = {}
    for line in open(os.path.join(ROOT, "tools", "desktop_cp.txt"), encoding="utf-8"):
        f = line.strip()
        if f and os.path.isfile(f):
            base = os.path.basename(f)
            if base not in chosen or os.path.getsize(f) > os.path.getsize(chosen[base]):
                chosen[base] = f
    for base, f in chosen.items():
        shutil.copy2(f, os.path.join(libs, base))

    # JRE 不再打进包里：两个游戏共用 /userdisk/shared/jre-pen，首次启动按
    # /userdisk/shared/launcher.conf 的 JVM_URL 下载一次（38MB），之后两个游戏都直接复用。
    # 需要内嵌（离线包）时设环境变量 BUNDLE_JRE=1。
    if os.environ.get("BUNDLE_JRE") == "1":
        shutil.copytree(os.path.join(ROOT, "tools", "jdk", "jre-pen"),
                        os.path.join(share, "jre"))
    shutil.copytree(os.path.join(ROOT, "cache", "rwx_full", "assets"), os.path.join(share, "assets"))

    # fontconfig + skiko 桩库（笔上没有 X11/GL/EGL）
    libDir = os.path.join(share, "lib")
    os.makedirs(libDir, exist_ok=True)
    shutil.copy2(os.path.join(ROOT, "tools", "jvmhost", "libfontconfig.so.1"),
                 os.path.join(libDir, "libfontconfig.so.1"))
    stubs = os.path.join(ROOT, "tools", "skiko", "stubs")
    # libX11 仍是空桩；libGL.so.1 换成链 libmali 的 shim（真 gl* + 空 glX*）；
    # libEGL 不再装桩 —— GPU 路径用 gpu-runtime/mali/lib/libEGL.so.1（真库）。
    shutil.copy2(os.path.join(stubs, "x11_stub.so"), os.path.join(libDir, "libX11.so.6"))
    glshim = os.path.join(ROOT, "build", "libGL.so.1")
    if os.path.exists(glshim):
        shutil.copy2(glshim, os.path.join(libDir, "libGL.so.1"))
    else:
        shutil.copy2(os.path.join(stubs, "gl_stub.so"), os.path.join(libDir, "libGL.so.1"))

    # 字体（Java2D / Skia 字体回退用）
    fonts = os.path.join(share, "fonts")
    os.makedirs(fonts, exist_ok=True)
    for fn in ("DroidSansFallback.ttf", "Roboto-Regular.ttf"):
        shutil.copy2(os.path.join(ROOT, "cache", "rwx_full", "assets", "font", fn), os.path.join(fonts, fn))

    # 默认共享配置占位
    conf = os.path.join(share, "launcher.conf.default")
    with open(conf, "w") as f:
        f.write('# 词典笔启动器共享配置（两个游戏共用）\nJVM_URL=https://49.234.39.198:8443/jre-pen.tar.gz\nLOG_URL=https://49.234.39.198:8443/log\nTOKEN=gcdMVhJhnqb1yCAZR86G8vYDAsNtUvksm-bcPdh1DNE\nCERT=-----BEGIN CERTIFICATE-----\\nMIIDIjCCAgqgAwIBAgIUBmFNDnGH6WhmWbHclB9ryg0Q13gwDQYJKoZIhvcNAQEL\\nBQAwGDEWMBQGA1UEAwwNNDkuMjM0LjM5LjE5ODAeFw0yNjEyMjExMjI0MzJaFw0z\\nNjEyMTgxMjI0MzJaMBgxFjAUBgNVBAMMDTQ5LjIzNC4zOS4xOTgwggEiMA0GCSqG\\nSIb3DQEBAQUAA4IBDwAwggEKAoIBAQDEZt/n0PWnmV+MinmXN4zdnbAJcYIJnoW+\\nD5GB3Nv6LkSJv1GyRIbtfu2sEDgoGbqnQm1bULwksurCNU2m0IDAqcpxAk6pLfic\\nO3TCKg5QvhNBx/CjiVRJ6H4KomcWzAF5WUbYbepROgHV8ff4PBfVIjEogY6NL7Fm\\n12KCpQgPtlI1n0yS+g1NzCItJ9YFAP6ea4PrAGHKXPzkFLQqRy+oD+1OTulOJj95\\nKMzqcJZ86qIcJF1icvNihHP+F++oxtoen0kozZcg0Va4JnX0Nxi0c+8cJKzriz1R\\nalRGDrulkWHTPyCFY/8WJqs6akEIupZakWFSBSz1EZwz+HMJCNC3AgMBAAGjZDBi\\nMB0GA1UdDgQWBBSf7VAY3InG5JZNoVamlzWsSY72jzAfBgNVHSMEGDAWgBSf7VAY\\n3InG5JZNoVamlzWsSY72jzAPBgNVHRMBAf8EBTADAQH/MA8GA1UdEQQIMAaHBDHq\\nJ8YwDQYJKoZIhvcNAQELBQADggEBAKtRkMalisgDgAsRXe2XxZqNGNl8L7CO5ls+\\nKnyZI723Mn3ioEPYC0egWyEBSGAmHC4l5hkvEQjqTVxxEqwYSnYZBRPY8v+DEW6G\\n6X1cPRataaiMO04kn7qqYe9Yy4fqtc01aR46TfLfDS90DUoGjWigRPwvrD/J3VfD\\nJVOi0sprVlTwHe2G3Q7IRnJyFU4C4JKavNtKswqyGBgzFFmRjILTEki/GYgbPHXo\\nacbgPOMssPHLqDEHF3ZFAA37G4NxeVg74ZglPwBJtUHElAZJj4nFI10p9Vpsql1v\\nsMWyH3MaH8wSRyrYEKbdxNytPFAnKGLWZxNwzDGMcsW6djcWWgA=\\n-----END CERTIFICATE-----\\n\nFEEDBACK=0\n')

    # install 的 amr 解包对 0 字节 entry 会 zlib inflate 失败：给空标记文件补 1 字节
    for root, _, files in os.walk(STAGE):
        for fn in files:
            fp = os.path.join(root, fn)
            if os.path.getsize(fp) == 0:
                with open(fp, "wb") as f:
                    f.write(b"\n")

    # 图标：按桌面 rwx.desktop 里的 Icon= 取（build/amr_stage/app_icon.png 已由它生成）
    for fname in ("app.js.bin", "index.js.bin", "app_icon.png"):
        src = os.path.join(ROOT, "build", "amr_stage", fname)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(STAGE, fname))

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
