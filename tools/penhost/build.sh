#!/bin/bash
# penhost（no-OpenFalcon 自立宿主）编译脚本
#
# aarch64（X7/X7P/P5，DRM/KMS 输出）：
#   aarch64-linux-gnu-gcc -O2 -DPENHOST_HAVE_DRM -I/usr/include/libdrm -o penhost penhost.c -ldrm
# armv7（CVI/CV1826，FBDEV 输出，不需要 libdrm）：
#   arm-linux-gnueabihf-gcc -O2 -o penhost penhost.c
set -e
cd "$(dirname "$0")"
if aarch64-linux-gnu-gcc --version >/dev/null 2>&1 && [ -f /usr/include/xf86drm.h ]; then
  aarch64-linux-gnu-gcc -O2 -DPENHOST_HAVE_DRM -I/usr/include/libdrm -o penhost penhost.c -ldrm
  echo "built (aarch64 + DRM): $(pwd)/penhost"
else
  aarch64-linux-gnu-gcc -O2 -o penhost penhost.c
  echo "built (aarch64, fbdev only): $(pwd)/penhost"
fi
