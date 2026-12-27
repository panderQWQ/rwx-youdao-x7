#!/bin/bash
# armv7 (CV1826/CVI) cross compile wrapper — glibc 2.23 sysroot (X5 sysroot) + gcc-14 armhf
# usage: bash _work/noof/armcc.sh [-c|-E|-S] <src> -o <out> [extra flags]
set -e
ROOT=/home/pyx20130316/Desktop/miniapp/_work/noof
export LD_LIBRARY_PATH=$ROOT/armv7tk/root/usr/lib/aarch64-linux-gnu
GCC=$ROOT/armv7tk/root/usr/bin/arm-linux-gnueabihf-gcc-14
SYS=$ROOT/x5sys
exec "$GCC" --sysroot=$SYS \
  -I$SYS/usr/include -I$SYS/usr/include/arm-linux-gnueabihf \
  -L$SYS/usr/lib/arm-linux-gnueabihf -L$SYS/lib/arm-linux-gnueabihf \
  "$@"
