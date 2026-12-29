#!/bin/bash
# 编 skiko 的子目录源码（commonMain/node、jvmMain 下 icu/impl/node/paragraph/shaper/skottie/sksg/svg）
# 这些当初漏在主 build_skiko_arm32.sh 之外，导致 RenderNode 的 27 个 C++ 符号未定义（运行时 NoSuchMethodError）。
# 用法: bash build_skiko_sub_arm32.sh   （产物进 $OUT_SUB）
set -u
ROOT=${ROOT:-/home/pyx20130316/Desktop/miniapp/_work/noof}
S=$ROOT/skia_src/skia-m150-1f14f1166a
K=$ROOT/skiko_src/skiko-0.150.1/skiko
JDK=${JDK:-/home/pyx20130316/Desktop/miniapp/rwx-port/tools/jdk/jdk-25.0.5.1+2}
OUT_SUB=$ROOT/SKIKO_SUB_OUT
mkdir -p "$OUT_SUB"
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
SRCS=$(find "$K/src/commonMain/cpp/common" "$K/src/jvmMain/cpp/common" -mindepth 2 -name '*.cpp' -o -mindepth 2 -name '*.cc' 2>/dev/null)
echo "sub sources: $(echo "$SRCS" | wc -w)"
for f in $SRCS; do
  d=$(basename "$(dirname "$f")")
  o="$OUT_SUB/${d}_$(basename "${f%.*}").o"
  if [ -f "$o" ]; then continue; fi
  if ! "$GCC" --sysroot="$SYS" "${CFLAGS[@]}" -c -o "$o" "$f" 2>"$o.err"; then
    echo "FAIL $f"; head -4 "$o.err"
  fi
done
echo "sub objs: $(ls "$OUT_SUB"/*.o 2>/dev/null | wc -l)"
