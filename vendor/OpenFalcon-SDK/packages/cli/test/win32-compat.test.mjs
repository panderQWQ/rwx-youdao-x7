// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import * as zlib from "node:zlib";
import {
  compileOpenFalconSfc,
  compileQuickJsBc5Module,
  packDirectoryToAmr,
} from "../../vite-plugin/dist/index.js";
import { DEVICE_PRESETS } from "../dist/presets.js";
import { verifyAmr as verifyAmrImpl } from "../dist/verify-amr.js";

test("win32 path normalization produces POSIX forward slashes", () => {
  const root = "C:\\Users\\Developer Name\\my app";
  const file = "C:\\Users\\Developer Name\\my app\\src\\pages\\index.vue";
  const rel = path.win32.relative(root, file).replace(/\\/g, "/");
  assert.equal(rel, "src/pages/index.vue");
});

test("SFC compiler compiles TypeScript + Strip CSS and flags unsupported CSS", () => {
  const sfc = `
<template>
  <div class="box"><text class="title">{{ msg }}</text></div>
</template>
<script lang="ts">
export default { data() { return { msg: "ok" as string }; } };
</script>
<style>
.box { display: flex; flex-direction: column; box-shadow: 0 2px 4px #000; }
.title { font-size: 16spx; color: #ffffff; }
</style>`;
  const res = compileOpenFalconSfc(sfc, "src/pages/index.vue");
  assert.match(res.code, /__of_sfc__\.render\s*=/);
  assert.match(res.code, /"fontSize":"16spx"/);
  assert.ok(res.warnings.some((w) => w.includes("box-shadow")));
});

test("QuickJS WASM compiler emits BC_VERSION=5 bytecode", async () => {
  const buf = await compileQuickJsBc5Module("test.js", "export default function(){ return 42; }", {
    stripDebug: true,
  });
  assert.equal(buf[0], 0x05);
  assert.ok(buf.length > 10);
});

test("packDirectoryToAmr + verifyAmr validate starter .amr", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "of-verify-test-"));
  try {
    fs.mkdirSync(path.join(tmpDir, "of_app"), { recursive: true });
    fs.writeFileSync(
      path.join(tmpDir, "manifest.json"),
      JSON.stringify({
        appName: "UnitTest",
        appid: "org.openpen.unittest",
        version: "1.0.0",
        openfalcon: { entry: "of_app/app.js", openSource: true, designHeight: 240 },
      })
    );
    fs.writeFileSync(path.join(tmpDir, "of_app/app.js"), "export default {};");
    fs.writeFileSync(path.join(tmpDir, "app.js.bin"), Buffer.from([0x01, 0x00]));
    fs.writeFileSync(path.join(tmpDir, "index.js.bin"), Buffer.from([0x01, 0x00]));

    const amrOut = path.join(tmpDir, "out.amr");
    const packed = packDirectoryToAmr(tmpDir, amrOut);
    assert.ok(packed.fileCount >= 4);

    const v = verifyAmrImpl(amrOut);
    assert.equal(v.ok, true, `Expected verifyAmr ok, got errors: ${v.errors.join("; ")}`);
    assert.equal(v.appId, "org.openpen.unittest");
    assert.ok(v.sha256.length === 64);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("verifyAmr rejects ZIP entries containing Windows backslashes", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "of-badzip-"));
  try {
    const nameBuf = Buffer.from("of_app\\app.js", "utf8");
    const data = Buffer.from("export default {};", "utf8");
    const deflated = zlib.deflateRawSync(data);
    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(8, 8);
    lfh.writeUInt32LE(deflated.length, 18);
    lfh.writeUInt32LE(data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(deflated.length, 20);
    cdh.writeUInt32LE(data.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);

    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdh.length + nameBuf.length, 12);
    eocd.writeUInt32LE(lfh.length + nameBuf.length + deflated.length, 16);

    const badZip = path.join(tmpDir, "bad.amr");
    fs.writeFileSync(badZip, Buffer.concat([lfh, nameBuf, deflated, cdh, nameBuf, eocd]));
    const v = verifyAmrImpl(badZip);
    assert.equal(v.ok, false);
    assert.ok(v.errors.some((e) => e.includes("backslash")));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("DEVICE_PRESETS matches real hardware screen dimensions", () => {
  assert.equal(DEVICE_PRESETS.r3.width, 640);
  assert.equal(DEVICE_PRESETS.r3.height, 172);
  assert.equal(DEVICE_PRESETS.p5.width, 960);
  assert.equal(DEVICE_PRESETS.p5.height, 266);
});

test("SFC compiler compiles <video> component cleanly and SDK exports audio/media APIs", async () => {
  const sfc = `
<template>
  <div class="wrap">
    <video ref="v" class="vid" src="app://assets/sample.mp4" poster="app://assets/icon.png" autoplay loop />
  </div>
</template>
<script lang="ts">
export default { name: "VideoTest" };
</script>
<style>
.wrap { flex-direction: column; width: 100%; height: 100%; }
.vid { width: 220spx; height: 110spx; border-radius: 8spx; }
</style>`;
  const res = compileOpenFalconSfc(sfc, "src/pages/video-test.vue");
  assert.match(res.code, /_c\('video'/);
  assert.equal(res.warnings.length, 0);

  const sdkMod = await import("../../sdk/dist/index.js");
  assert.equal(typeof sdkMod.createAudioPlayer, "function");
  assert.equal(typeof sdkMod.playAudio, "function");
  assert.equal(typeof sdkMod.pauseAudio, "function");
  assert.equal(typeof sdkMod.updateMediaSession, "function");
  assert.equal(typeof sdkMod.onMediaAction, "function");
  assert.equal(typeof sdkMod.openWith, "function");
  assert.equal(typeof sdkMod.pickFile, "function");
  assert.equal(typeof sdkMod.startIntent, "function");
  assert.equal(typeof sdkMod.startIntentForResult, "function");
  assert.equal(typeof sdkMod.onIntent, "function");
  assert.equal(typeof sdkMod.finishIntent, "function");
  assert.equal(typeof sdkMod.persistUriPermission, "function");
});

test("verifyAmr validates openfalcon.intents rules in manifest.json", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "of-intent-amr-"));
  const badAmr = path.join(tmpDir, "bad.amr");
  const goodAmr = path.join(tmpDir, "good.amr");
  try {
    const commonFiles = {
      "app.js": "console.log('ok');",
      "of_app/app.js": "console.log('ok');",
    };
    fs.writeFileSync(path.join(tmpDir, "app.js"), commonFiles["app.js"]);
    fs.writeFileSync(path.join(tmpDir, "app.js.bin"), Buffer.from([0x01, 0x00]));
    fs.writeFileSync(path.join(tmpDir, "index.js.bin"), Buffer.from([0x01, 0x00]));
    fs.mkdirSync(path.join(tmpDir, "of_app"));
    fs.writeFileSync(path.join(tmpDir, "of_app/app.js"), commonFiles["of_app/app.js"]);

    fs.writeFileSync(
      path.join(tmpDir, "manifest.json"),
      JSON.stringify({
        appid: "org.openpen.reader.test",
        appName: "Reader Test",
        version: "1.0.0",
        openfalcon: {
          minApiLevel: 3,
          openSource: true,
          intents: [{ actions: [], extensions: ".txt" }],
        },
      })
    );
    packDirectoryToAmr(tmpDir, badAmr);
    const badRes = verifyAmrImpl(badAmr);
    assert.equal(badRes.ok, false);
    assert.ok(badRes.errors.some((e) => e.includes("openfalcon.intents[0]")));

    fs.writeFileSync(
      path.join(tmpDir, "manifest.json"),
      JSON.stringify({
        appid: "org.openpen.reader.test",
        appName: "Reader Test",
        version: "1.0.0",
        openfalcon: {
          minApiLevel: 3,
          openSource: true,
          intents: [
            {
              actions: ["view"],
              extensions: [".txt", ".md"],
              mimeTypes: ["text/*"],
              page: "index",
              label: "小说阅读器",
            },
          ],
        },
      })
    );
    packDirectoryToAmr(tmpDir, goodAmr);
    const goodRes = verifyAmrImpl(goodAmr);
    assert.equal(goodRes.ok, true, goodRes.errors.join("; "));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
