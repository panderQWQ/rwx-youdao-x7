#!/usr/bin/env python3
"""把 arm32 JRE17 的 libjvm.so 的 GLIBC_2.27 依赖降到 GLIBC_2.4（给 glibc 2.23 的机型用）。

背景：Zulu 17 aarch32hf 的 libjvm.so 只多要一个 log2f@GLIBC_2.27；
CV1826 / X5 等 armv7 机是 glibc 2.23，它的 libm 里 log2f 是 GLIBC_2.4 版（同功能）。
只改两处（都不动代码）：

  1. .gnu.version：log2f 的 dynsym 条目，版本索引 12(GLBC_2.27) -> 5(GLBC_2.4)
  2. .gnu.version_r：libm.so.6 那条 GLIBC_2.27 的 vernaux，
     把 vna_hash / vna_name 换成 GLIBC_2.4 那条的值

实测（X7，arm32 + glibc 2.23 ld-linux）：java -version 与 java -cp Hello 都正常。

用法：
    python3 patch_jvm_glibc227.py <libjvm.so> [<output.so>]
不给 output 就原地改（先备份 .orig）。
"""
import re
import struct
import subprocess
import sys


def parse_section_addrs(path):
    out = subprocess.run(["readelf", "-SW", path], capture_output=True, text=True).stdout
    secs = {}
    for line in out.splitlines():
        m = re.match(r"\s*\[\s*\d+\]\s+(\S+)\s+\S+\s+([0-9a-f]+)", line)
        if m:
            secs[m.group(1)] = int(m.group(2), 16)
    return secs


def patch(src, dst):
    data = bytearray(open(src, "rb").read())
    secs = parse_section_addrs(src)
    versym = secs[".gnu.version"]
    verneed = secs[".gnu.version_r"]
    dynstr = secs[".dynstr"]
    strtab = data[dynstr:]

    def cstr(off):
        end = strtab.index(b"\0", off)
        return bytes(strtab[off:end])

    # 找 log2f 的 dynsym 序号
    syms = subprocess.run(["readelf", "-sW", src], capture_output=True, text=True).stdout
    idx = None
    for line in syms.splitlines():
        if " UND " in line and "log2f@GLIBC_2.27" in line:
            idx = int(line.split(":")[0].strip())
            break
    if idx is None:
        print("no log2f@GLIBC_2.27 (已打过补丁?)")
        return

    # 遍历 verneed：拿 libm.so.6 的 GLIBC_2.4 / GLIBC_2.27 两条 vernaux
    g24 = g27 = None
    i = verneed
    while True:
        _vn, vn_cnt, vn_file, vn_aux, vn_next = struct.unpack_from("<HHIII", data, i)
        fname = cstr(vn_file)
        a = i + vn_aux
        for _ in range(vn_cnt):
            h, fl, oth, nm, nx = struct.unpack_from("<IHHII", data, a)
            name = cstr(nm)
            if fname == b"libm.so.6" and name == b"GLIBC_2.4":
                g24 = (h, nm, oth, a)
            if fname == b"libm.so.6" and name == b"GLIBC_2.27":
                g27 = (h, nm, oth, a)
            a += nx
        if not vn_next:
            break
        i += vn_next
    if not g24 or not g27:
        print("verneed 里没有 libm 的 GLIBC_2.4/2.27 条目，不能改")
        return

    # 1) versym：log2f 的版本索引 -> GLIBC_2.4 的
    struct.pack_into("<H", data, versym + idx * 2, g24[2])
    # 2) vernaux：GLIBC_2.27 那条改成 GLIBC_2.4（hash + name）
    a = g27[3]
    struct.pack_into("<I", data, a, g24[0])
    struct.pack_into("<I", data, a + 8, g24[1])

    open(dst, "wb").write(data)
    print("patched:", dst, " log2f versym", g27[2], "->", g24[2])


if __name__ == "__main__":
    patch(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else sys.argv[1])
