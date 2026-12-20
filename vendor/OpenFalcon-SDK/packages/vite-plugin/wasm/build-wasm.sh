#!/usr/bin/env bash
# SPDX-License-Identifier: MIT
set -euo pipefail

WASM_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${WASM_DIR}/../../../.." && pwd)"
QUICKJS_DIR="${REPO_ROOT}/openfalcon/third_party/quickjs"
CLANG_RES_INC="$(clang -print-resource-dir)/include"

if [[ ! -f "${QUICKJS_DIR}/quickjs.c" ]]; then
  echo "[build-wasm] ERROR: QuickJS sources not found at ${QUICKJS_DIR}" >&2
  exit 1
fi

OUT_WASM="${WASM_DIR}/qjs-bc5.wasm"

clang --target=wasm32 \
  -O2 \
  -ffreestanding \
  -nostdlib \
  -nostdinc \
  -isystem "${CLANG_RES_INC}" \
  -I "${WASM_DIR}/sysroot-include" \
  -I "${QUICKJS_DIR}" \
  -DEMSCRIPTEN=1 \
  -D_GNU_SOURCE \
  -DCONFIG_VERSION=\"2025-09-13\" \
  -fno-builtin-printf \
  -ffunction-sections \
  -fdata-sections \
  -Wno-everything \
  -Wl,--no-entry \
  -Wl,--gc-sections \
  -Wl,--allow-undefined \
  -Wl,-z,stack-size=1048576 \
  -o "${OUT_WASM}" \
  "${WASM_DIR}/qjs_wasm_compiler.c" \
  "${QUICKJS_DIR}/quickjs.c" \
  "${QUICKJS_DIR}/libregexp.c" \
  "${QUICKJS_DIR}/libunicode.c" \
  "${QUICKJS_DIR}/cutils.c" \
  "${QUICKJS_DIR}/dtoa.c"

ls -lh "${OUT_WASM}"
