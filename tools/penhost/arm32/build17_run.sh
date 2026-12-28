#!/bin/bash
set -u
ROOT=/home/pyx20130316/Desktop/miniapp/rwx-port
cd $ROOT/cache/rwx_full_17 || exit 1
export JAVA_HOME=$ROOT/tools/jdk/jdk-25.0.5.1+2
export GRADLE_USER_HOME=$ROOT/tools/gradle_home
exec $ROOT/tools/gradle98/gradle-9.8.0/bin/gradle --no-daemon --offline --max-workers=1 \
  -Dorg.gradle.jvmargs="-Xmx900m -XX:MaxMetaspaceSize=256m" \
  -Dkotlin.compiler.execution.strategy=in-process \
  :core:jar :mod-api:jar :ui:jvmJar :builtin-mods:area-control:jar :desktop:compileKotlin
