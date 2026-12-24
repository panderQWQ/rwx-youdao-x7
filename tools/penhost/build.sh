#!/bin/bash
# penhost（no-OpenFalcon 自立宿主）编译脚本
# 需要 aarch64 交叉编译器 + libdrm 头文件（libdrm-dev）
set -e
cd "$(dirname "$0")"
aarch64-linux-gnu-gcc -O2 -I/usr/include/libdrm -o penhost penhost.c -ldrm
echo "built: $(pwd)/penhost"
