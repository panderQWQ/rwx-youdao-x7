// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function collectFilesRecursive(rootDir: string, currentDir = "", skipPredicate?: (rel: string) => boolean): string[] {
  const fullDir = currentDir ? path.join(rootDir, currentDir) : rootDir;
  const entries = fs.readdirSync(fullDir, { withFileTypes: true });
  const results: string[] = [];
  for (const ent of entries) {
    const rel = currentDir ? `${currentDir}/${ent.name}` : ent.name;
    if (skipPredicate?.(rel)) continue;
    if (ent.isDirectory()) {
      results.push(...collectFilesRecursive(rootDir, rel, skipPredicate));
    } else if (ent.isFile()) {
      results.push(rel);
    }
  }
  return results.sort();
}

/**
 * Packs a staging directory into a standard ZIP-formatted `.amr` MiniApp archive using Node built-in `zlib`.
 */
export function packDirectoryToAmr(sourceDir: string, outAmrPath: string): { fileCount: number; byteSize: number } {
  const absOut = path.resolve(outAmrPath);
  const files = collectFilesRecursive(sourceDir, "", (rel) => {
    const full = path.resolve(sourceDir, rel);
    return full === absOut || rel.endsWith(".amr");
  });

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const relPath of files) {
    const nameBuf = Buffer.from(relPath.replace(/\\/g, "/"), "utf8");
    const rawData = fs.readFileSync(path.join(sourceDir, relPath));
    const fileCrc = crc32(rawData);
    const deflated = zlib.deflateRawSync(rawData, { level: 9 });
    const useDeflate = deflated.length < rawData.length;
    const body = useDeflate ? deflated : rawData;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + filename)
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0); // signature
    lfh.writeUInt16LE(20, 4);         // version needed (2.0)
    lfh.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt16LE(0, 10);         // mod time
    lfh.writeUInt16LE(0x21, 12);      // mod date
    lfh.writeUInt32LE(fileCrc, 14);
    lfh.writeUInt32LE(body.length, 18);
    lfh.writeUInt32LE(rawData.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);

    localParts.push(lfh, nameBuf, body);

    // Central directory header (46 bytes + filename)
    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(0x031e, 4);     // Unix, 3.0
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0x0800, 8);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0x21, 14);
    cdh.writeUInt32LE(fileCrc, 16);
    cdh.writeUInt32LE(body.length, 20);
    cdh.writeUInt32LE(rawData.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    const mode = relPath.endsWith(".so") ? 0o100755 : 0o100644;
    cdh.writeUInt32LE((mode << 16) >>> 0, 38);
    cdh.writeUInt32LE(offset, 42);

    centralParts.push(cdh, nameBuf);
    offset += lfh.length + nameBuf.length + body.length;
  }

  const centralDirBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const archive = Buffer.concat([...localParts, centralDirBuf, eocd]);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });
  fs.writeFileSync(absOut, archive);
  return { fileCount: files.length, byteSize: archive.length };
}
