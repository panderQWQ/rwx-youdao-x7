#!/bin/bash
# 把 RWX 源码副本改成 JVM17 目标（给 arm32 JRE17 用），并离线编译 class
# 用法: bash tools/penhost/arm32/make_jvm17.sh  （在 rwx-port 同级环境执行）
set -u
SRC=${1:-/home/pyx20130316/Desktop/miniapp/rwx-port/cache/rwx_full}
DST=${2:-/home/pyx20130316/Desktop/miniapp/rwx-port/cache/rwx_full_17}
if [ ! -d "$DST" ]; then cp -a "$SRC" "$DST"; fi
cd "$DST"
sed -i 's/JVM_25/JVM_17/g; s/options.release = 25/options.release = 17/g' $(grep -rl 'JVM_25\|options.release = 25' --include=*.kts . | grep -v buildSrc)
# area-control 原来没有显式 jvmTarget，补上
python3 - <<'PY'
p='builtin-mods/area-control/build.gradle.kts'
s=open(p).read()
if 'JVM_17' not in s:
    s=s.replace('kotlin { jvmToolchain(25) }',
        'kotlin {\n    jvmToolchain(25)\n    compilerOptions {\n        jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)\n    }\n}')
    open(p,'w').write(s)
PY
ROOT=/home/pyx20130316/Desktop/miniapp/rwx-port
export JAVA_HOME=$ROOT/tools/jdk/jdk-25.0.5.1+2
export GRADLE_USER_HOME=$ROOT/tools/gradle_home
# 内存受限：no-daemon、单 worker、堆 900m，避免 8G 主机 OOM（曾两次整机重启）
$ROOT/tools/gradle98/gradle-9.8.0/bin/gradle --no-daemon --offline --max-workers=1 \
  -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=256m" \
  -Dkotlin.compiler.execution.strategy=in-process \
  :core:jar :mod-api:jar :ui:jvmJar :builtin-mods:area-control:jar :desktop:compileKotlin
