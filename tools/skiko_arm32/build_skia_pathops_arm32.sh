#!/bin/bash
set -u
ROOT=/home/pyx20130316/Desktop/miniapp/_work/noof
S=/home/pyx20130316/Desktop/miniapp/_work/skia_src/skia-m150-1f14f1166a
export LD_LIBRARY_PATH=$ROOT/armv7tk/root/usr/lib/aarch64-linux-gnu
GCC=$ROOT/armv7tk/root/usr/bin/arm-linux-gnueabihf-g++-14
cd "$S/out/arm32" || exit 1
grep -o '\-o obj/src/pathops/[^ ]*' $ROOT/pathops_cmds.txt | awk '{print $2}' | xargs -n1 dirname | sort -u | xargs mkdir -p
cat $ROOT/pathops_cmds.txt | xargs -P 4 -d '\n' -I{} bash -c '
  c="{}"
  c="${c/g++ /'"$GCC"' --sysroot='"$ROOT"'/x5sys -I'"$ROOT"'/sysinc -I'"$ROOT"'/sysinc/harfbuzz -I'"$ROOT"'/sysinc/freetype2 }"
  eval "$c" 2>/tmp/pathops_err.txt || { echo "FAIL"; head -3 /tmp/pathops_err.txt; }
'
ls obj/src/pathops/*.o | wc -l
