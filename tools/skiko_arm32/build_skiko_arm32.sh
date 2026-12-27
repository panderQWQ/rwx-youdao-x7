#!/bin/bash
# 编译 skiko JNI 绑定 cpp 为 armv7（CV1826/CVI, glibc 2.23）
set -u
ROOT=/home/pyx20130316/Desktop/miniapp/_work/noof
S=$ROOT/skia_src/skia-m150-1f14f1166a
K=$ROOT/skiko_src/skiko-0.150.1/skiko
JDK=/home/pyx20130316/Desktop/miniapp/rwx-port/tools/jdk/jdk-25.0.5.1+2
OUT=$ROOT/skiko_obj_arm32
mkdir -p "$OUT"
export LD_LIBRARY_PATH=$ROOT/armv7tk/root/usr/lib/aarch64-linux-gnu
GCC=$ROOT/armv7tk/root/usr/bin/arm-linux-gnueabihf-g++-14
SYS=$ROOT/x5sys
CFLAGS=(
  -O2 -fPIC -fno-rtti -fno-exceptions -fvisibility=hidden -fvisibility-inlines-hidden
  -DGL_GLEXT_PROTOTYPES -DSK_GANESH -DSK_GL -DSK_SUPPORT_GPU=1
  -DSK_SHAPER_HARFBUZZ_AVAILABLE -DSK_UNICODE_AVAILABLE -DSK_SHAPER_UNICODE_AVAILABLE
  -DSK_USING_THIRD_PARTY_ICU -DU_DISABLE_RENAMING=0 -DU_DISABLE_VERSION_SUFFIX=1
  -DU_HAVE_LIB_SUFFIX=1 -DU_LIB_SUFFIX_C_NAME=_skiko
  -DSK_ALLOW_STATIC_GLOBAL_INITIALIZERS=1 -DSK_FORCE_DISTANCE_FIELD_TEXT=0
  -DSK_GAMMA_APPLY_TO_A8 -DSK_GAMMA_SRGB -DSK_SCALAR_TO_FLOAT_EXCLUDED -DSK_SUPPORT_OPENCL=0
  -DSK_BUILD_FOR_LINUX -D_GLIBCXX_USE_CXX11_ABI=0 -D_TIME_BITS=32 -D_FILE_OFFSET_BITS=32
  -I$S -I$S/include -I$S/include/core -I$S/include/gpu -I$S/include/effects -I$S/include/pathops
  -I$S/include/utils -I$S/include/codec -I$S/include/svg
  -I$S/modules/skottie/include -I$S/modules/skparagraph/include -I$S/modules/skshaper/include
  -I$S/modules/skunicode/include -I$S/modules/sksg/include -I$S/modules/svg/include -I$S/modules/jsonreader
  -I$ROOT/sysinc -I$ROOT/sysinc/harfbuzz -I$ROOT/sysinc/freetype2
  -I$ROOT/sysinc/GL -I$ROOT/sysinc/X11 -I/usr/include/dbus-1.0 -I/usr/lib/aarch64-linux-gnu/dbus-1.0/include
  -I$K/src/jvmMain/cpp/common -I$K/src/jvmMain/cpp/include -I$K/src/awtMain/cpp/include
  -I$K/src/commonMain/cpp/common/include -I$JDK/include -I$JDK/include/linux
)
SRCS=$(ls "$K"/src/commonMain/cpp/common/*.cc "$K"/src/jvmMain/cpp/common/*.cc "$K"/src/awtMain/cpp/linux/*.cc 2>/dev/null)
echo "sources: $(echo "$SRCS" | wc -l)"
for f in $SRCS; do
  o="$OUT/$(basename "${f%.cc}").o"
  if [ -f "$o" ]; then continue; fi
  if ! "$GCC" --sysroot="$SYS" "${CFLAGS[@]}" -c -o "$o" "$f" 2>"$o.err"; then
    echo "FAIL $f"; head -4 "$o.err"
  fi
done
echo "objs: $(ls "$OUT"/*.o 2>/dev/null | wc -l)"
