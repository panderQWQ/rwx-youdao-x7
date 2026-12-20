#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

# Locate openfalcon-sdk root (supports monorepo templates/ and standalone falcon create projects)
SDK_DIR="${OPENFALCON_SDK_DIR:-}"
if [[ -z "${SDK_DIR}" && -f "${ROOT_DIR}/../../native/include/openfalcon_game.h" ]]; then
    SDK_DIR="$(cd "${ROOT_DIR}/../.." && pwd)"
fi
if [[ -z "${SDK_DIR}" ]] && command -v falcon >/dev/null 2>&1; then
    FALCON_BIN="$(readlink -f "$(command -v falcon)")"
    SDK_CAND="$(cd "$(dirname "${FALCON_BIN}")/../../.." && pwd)"
    if [[ -d "${SDK_CAND}/packages" ]]; then
        SDK_DIR="${SDK_CAND}"
    fi
fi

# Locate OpenPenOS build root (for p5-sysroot / x5-toolchain / x5-sysroot)
OPENPENOS_DIR="${OPENPENOS_DIR:-}"
if [[ -z "${OPENPENOS_DIR}" && -n "${SDK_DIR}" && -d "${SDK_DIR}/../build" ]]; then
    OPENPENOS_DIR="$(cd "${SDK_DIR}/.." && pwd)"
elif [[ -z "${OPENPENOS_DIR}" && -d "/home/xiaoheng/Documents/youdao/OpenPenOS/build" ]]; then
    OPENPENOS_DIR="/home/xiaoheng/Documents/youdao/OpenPenOS"
fi

if [[ -f "${ROOT_DIR}/third_party/openfalcon/include/openfalcon_game.h" ]]; then
    OF_INC_DIR="${ROOT_DIR}/third_party/openfalcon/include"
elif [[ -n "${SDK_DIR}" && -f "${SDK_DIR}/native/include/openfalcon_game.h" ]]; then
    OF_INC_DIR="${SDK_DIR}/native/include"
else
    echo "[native-game] ERROR: Cannot locate openfalcon_game.h" >&2
    exit 1
fi

if [[ -f "${ROOT_DIR}/third_party/openfalcon/compat/glibc_229_compat.cpp" ]]; then
    OF_COMPAT_CPP="${ROOT_DIR}/third_party/openfalcon/compat/glibc_229_compat.cpp"
elif [[ -n "${SDK_DIR}" && -f "${SDK_DIR}/native/compat/glibc_229_compat.cpp" ]]; then
    OF_COMPAT_CPP="${SDK_DIR}/native/compat/glibc_229_compat.cpp"
else
    OF_COMPAT_CPP=""
fi

read -r APP_ID APP_NAME < <(python3 - "${ROOT_DIR}/manifest.json" <<'PYEOF'
import json, sys
with open(sys.argv[1], "r", encoding="utf-8") as f:
    mf = json.load(f)
appid = mf.get("appid") or "org.openpen.starter-native-game"
appname = mf.get("appName") or "Native Strip Arena"
print(appid, json.dumps(appname))
PYEOF
)

STAGE="${ROOT_DIR}/build/amr_stage"
OUT_AMR="${ROOT_DIR}/dist/${APP_ID}.amr"

rm -rf "${STAGE}"
mkdir -p "${STAGE}/of_game/bin" "$(dirname "${OUT_AMR}")"

# 1. Host x86_64 binary (for OpenFalcon host simulator)
if [[ "$(uname -m)" == "x86_64" ]] && command -v cmake >/dev/null 2>&1; then
    cmake -S "${ROOT_DIR}" -B "${ROOT_DIR}/build/x64" -DCMAKE_BUILD_TYPE=Release >/dev/null
    cmake --build "${ROOT_DIR}/build/x64" -j"$(nproc)"
    cp -f "${ROOT_DIR}/build/x64/starter_native_game" "${STAGE}/of_game/bin/game_x64"
    strip --strip-unneeded "${STAGE}/of_game/bin/game_x64" || true
    chmod 0755 "${STAGE}/of_game/bin/game_x64"
fi

# 2. AArch64 binary (baseline glibc 2.29 when P5 sysroot is present)
P5_SYSROOT="${P5_SYSROOT:-${OPENPENOS_DIR:+${OPENPENOS_DIR}/build/p5-sysroot}}"
if command -v aarch64-linux-gnu-g++ >/dev/null 2>&1; then
    CXX_FLAGS=(-std=c++17 -O2 -I"${OF_INC_DIR}" -Wl,--as-needed)
    EXTRA_SRCS=()
    if [[ -n "${P5_SYSROOT}" && -d "${P5_SYSROOT}/lib" && -n "${OF_COMPAT_CPP}" ]]; then
        GCC_FULL="$(aarch64-linux-gnu-g++ -dumpfullversion)"
        GCC_SHORT="$(aarch64-linux-gnu-g++ -dumpversion)"
        GCC_INC="$(aarch64-linux-gnu-gcc -print-file-name=include)"
        CXX_INC=""
        for cv in "${GCC_FULL}" "${GCC_SHORT}"; do
            if [[ -d "/usr/aarch64-linux-gnu/include/c++/${cv}" ]]; then
                CXX_INC="/usr/aarch64-linux-gnu/include/c++/${cv}"
                break
            fi
        done
        CXX_FLAGS+=(-DOF_GLIBC_COMPAT_229=1 -DOF_GLIBC_COMPAT_229_WRAP_START_MAIN=1 -fno-semantic-interposition -mno-outline-atomics -nostdinc -nostdinc++ -D_GLIBCXX_USE_CXX11_ABI=1)
        if [[ -n "${CXX_INC}" ]]; then
            CXX_FLAGS+=(-isystem "${CXX_INC}")
            [[ -d "${CXX_INC}/aarch64-linux-gnu" ]] && CXX_FLAGS+=(-isystem "${CXX_INC}/aarch64-linux-gnu")
        fi
        CXX_FLAGS+=(-isystem "${GCC_INC}")
        [[ -d "${P5_SYSROOT}/usr/include/aarch64-linux-gnu" ]] && CXX_FLAGS+=(-isystem "${P5_SYSROOT}/usr/include/aarch64-linux-gnu")
        CXX_FLAGS+=(-isystem "${P5_SYSROOT}/usr/include"
            -B"${P5_SYSROOT}/usr/lib"
            -L"${P5_SYSROOT}/usr/lib/aarch64-linux-gnu" -L"${P5_SYSROOT}/lib/aarch64-linux-gnu"
            -L"${P5_SYSROOT}/usr/lib" -L"${P5_SYSROOT}/lib"
            -Wl,-rpath-link,"${P5_SYSROOT}/usr/lib/aarch64-linux-gnu:${P5_SYSROOT}/lib/aarch64-linux-gnu:${P5_SYSROOT}/usr/lib:${P5_SYSROOT}/lib"
            -Wl,--wrap=__libc_start_main)
        EXTRA_SRCS+=("${OF_COMPAT_CPP}")
    else
        CXX_FLAGS+=(-static-libstdc++ -static-libgcc)
    fi
    aarch64-linux-gnu-g++ "${CXX_FLAGS[@]}" "${ROOT_DIR}/src/main.cpp" "${EXTRA_SRCS[@]}" -o "${STAGE}/of_game/bin/game_arm64" -lm -lpthread -ldl
    aarch64-linux-gnu-strip --strip-unneeded "${STAGE}/of_game/bin/game_arm64" || true
    chmod 0755 "${STAGE}/of_game/bin/game_arm64"
fi

# 3. ARMv7 glibc 2.23 binary (CV1826 X5 / X6 Pro Gen1)
X5_TOOLCHAIN_BIN="${X5_TOOLCHAIN_BIN:-${OPENPENOS_DIR:+${OPENPENOS_DIR}/build/x5-toolchain/bin}}"
X5_SYSROOT="${X5_SYSROOT:-${OPENPENOS_DIR:+${OPENPENOS_DIR}/build/x5-sysroot}}"
if [[ -n "${X5_TOOLCHAIN_BIN}" && -x "${X5_TOOLCHAIN_BIN}/arm-linux-g++" && -d "${X5_SYSROOT}/lib" ]]; then
    "${X5_TOOLCHAIN_BIN}/arm-linux-g++" -std=c++17 -O2 \
        -mcpu=cortex-a53 -mfpu=neon-fp-armv8 -mfloat-abi=hard \
        --sysroot="${X5_SYSROOT}" -I"${OF_INC_DIR}" \
        -static-libstdc++ -static-libgcc -Wl,--as-needed \
        "${ROOT_DIR}/src/main.cpp" -o "${STAGE}/of_game/bin/game_arm32" -lm -lpthread -ldl
    "${X5_TOOLCHAIN_BIN}/arm-linux-strip" --strip-unneeded "${STAGE}/of_game/bin/game_arm32" || true
    chmod 0755 "${STAGE}/of_game/bin/game_arm32"
elif command -v arm-linux-gnueabihf-g++ >/dev/null 2>&1; then
    arm-linux-gnueabihf-g++ -std=c++17 -O2 -marm -march=armv7-a -mfpu=neon -mfloat-abi=hard \
        -I"${OF_INC_DIR}" -static-libstdc++ -static-libgcc -Wl,--as-needed \
        "${ROOT_DIR}/src/main.cpp" -o "${STAGE}/of_game/bin/game_arm32" -lm -lpthread -ldl
    arm-linux-gnueabihf-strip --strip-unneeded "${STAGE}/of_game/bin/game_arm32" || true
    chmod 0755 "${STAGE}/of_game/bin/game_arm32"
fi

cp -f "${ROOT_DIR}/manifest.json" "${STAGE}/manifest.json"

# 4. Generate BC_VERSION=1 stock firmware fallback stub
STUB_JS="${SDK_DIR}/packages/vite-plugin/dist/stub-bc-v1.js"
if [[ -n "${SDK_DIR}" && -f "${STUB_JS}" ]] && command -v node >/dev/null 2>&1; then
    node --input-type=module -e "
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const stub = await import(pathToFileURL('${STUB_JS}').href);
const name = ${APP_NAME};
fs.writeFileSync('${STAGE}/app.js.bin', stub.encodeQuickJsV1EvalModule('app.js', stub.buildStockFallbackAppScript(name)));
fs.writeFileSync('${STAGE}/index.js.bin', stub.encodeQuickJsV1EvalModule('index.js', stub.buildStockFallbackIndexScript()));
"
fi

# 5. Pack .amr archive
python3 - "${STAGE}" "${OUT_AMR}" <<'PYEOF'
import os, sys, zipfile
src, out = sys.argv[1:3]
with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as z:
    for root, _, files in os.walk(src):
        for f in sorted(files):
            fp = os.path.join(root, f)
            z.write(fp, os.path.relpath(fp, src))
print(f"[starter-native-game] Packaged {out} ({os.path.getsize(out) / 1024:.1f} KB)")
PYEOF