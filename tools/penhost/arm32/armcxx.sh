#!/bin/bash
# armv7 C++ cross compile wrapper
set -e
ROOT=/home/pyx20130316/Desktop/miniapp/_work/noof
export LD_LIBRARY_PATH=$ROOT/armv7tk/root/usr/lib/aarch64-linux-gnu
GCC=$ROOT/armv7tk/root/usr/bin/arm-linux-gnueabihf-g++-14
SYS=$ROOT/x5sys
exec "$GCC" --sysroot=$SYS \
  -I$ROOT/armv7tk/root/usr/arm-linux-gnueabihf/include/c++/14 \
  -I$ROOT/armv7tk/root/usr/arm-linux-gnueabihf/include/c++/14/arm-linux-gnueabihf \
  -I$SYS/usr/include -I$SYS/usr/include/arm-linux-gnueabihf \
  -L$ROOT/armv7tk/root/usr/lib/gcc-cross/arm-linux-gnueabihf/14 \
  -L$SYS/usr/lib/arm-linux-gnueabihf -L$SYS/lib/arm-linux-gnueabihf \
  "$@"
