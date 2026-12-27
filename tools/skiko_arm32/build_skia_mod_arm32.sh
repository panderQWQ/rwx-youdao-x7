#!/bin/bash
# 用树莓派导出的 skia 模块编译命令，在本机（4 核）编 arm32 的 skia 模块对象
set -u
ROOT=/home/pyx20130316/Desktop/miniapp/_work/noof
S=/home/pyx20130316/Desktop/miniapp/_work/skia_src/skia-m150-1f14f1166a
export LD_LIBRARY_PATH=$ROOT/armv7tk/root/usr/lib/aarch64-linux-gnu
GCC=$ROOT/armv7tk/root/usr/bin/arm-linux-gnueabihf-g++-14
cd "$S/out/arm32" || exit 1
grep '^g++ ' $ROOT/skmod_cmds.txt | grep -E '\-o obj/modules/' > $ROOT/skmod_obj_cmds.txt
wc -l < $ROOT/skmod_obj_cmds.txt
cat $ROOT/skmod_obj_cmds.txt | xargs -P 4 -d '\n' -I{} bash -c '
  c="{}"
  c="${c/g++ /'"$GCC"' --sysroot='"$ROOT"'/x5sys -I'"$ROOT"'/sysinc -I'"$ROOT"'/sysinc/harfbuzz -I'"$ROOT"'/sysinc/freetype2 -I/usr/include/dbus-1.0 -I/usr/lib/aarch64-linux-gnu/dbus-1.0/include }"
  eval "$c" 2>/tmp/skmod_err_$$.txt || { echo "FAIL: $c"; head -3 /tmp/skmod_err_$$.txt; }
'
find obj/modules -name '*.o' | wc -l
