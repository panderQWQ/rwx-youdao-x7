// SPDX-License-Identifier: MIT
// Browser runtime shim for `falcon dev --web` Strip Simulator.
(function (g) {
  "use strict";

  var SIM = (g.__OF_SIM__ = g.__OF_SIM__ || {
    preset: null,
    manifest: {},
    appId: "org.openpen.app",
    designHeight: 240,
    keepScreenOn: false,
    immersiveMode: false,
    verboseLogs: true,
    gripHand: "right",
    logs: [],
    errors: [],
    listeners: Object.create(null),
    falconListeners: Object.create(null),
    broadcastListeners: Object.create(null),
    intentListeners: [],
    pendingIntent: null,
    lastIntent: null,
    intentDefaults: Object.create(null),
    uriGrants: Object.create(null),
    pendingIntentResultResolve: null,
    scanListeners: [],
    clipboardText: "",
    tmpFs: Object.create(null),
    memKv: Object.create(null),
    blobUrls: Object.create(null),
    mediaSession: {
      active: false,
      playing: false,
      paused: false,
      appId: "",
      appName: "",
      title: "",
      artist: "",
      coverUri: "",
      positionMs: 0,
      durationMs: 0,
      rate: 1,
      explicitSdk: false,
    },
    mediaActionHandler: null,
    activeVideoEl: null,
    rootVm: null,
    pageVm: null,
    hooks: {},
  });

  function emitSimEvent(type, detail) {
    if (typeof SIM.hooks.onEvent === "function") {
      try {
        SIM.hooks.onEvent(type, detail);
      } catch (_) {}
    }
  }

  function pushLog(level, msg) {
    var entry = {
      seq: SIM.logs.length + 1,
      timestampMs: Date.now(),
      level: level,
      appId: SIM.appId,
      message: String(msg),
    };
    SIM.logs.push(entry);
    if (SIM.logs.length > 300) SIM.logs.shift();
    emitSimEvent("log", entry);
  }

  function pushError(source, msg) {
    var entry = {
      seq: SIM.errors.length + 1,
      timestampMs: Date.now(),
      appId: SIM.appId,
      source: source,
      message: String(msg),
    };
    SIM.errors.push(entry);
    if (SIM.errors.length > 100) SIM.errors.shift();
    pushLog("E", "[" + source + "] " + entry.message);
    emitSimEvent("error", entry);
  }

  // Hook console so simulator console pane captures MiniApp logs without losing DevTools output
  (function () {
    var orig = {
      log: console.log.bind(console),
      info: console.info.bind(console),
      warn: console.warn.bind(console),
      error: console.error.bind(console),
    };
    function fmt(args) {
      return Array.prototype.slice
        .call(args)
        .map(function (a) {
          if (typeof a === "string") return a;
          try {
            return JSON.stringify(a);
          } catch (_) {
            return String(a);
          }
        })
        .join(" ");
    }
    console.log = function () {
      pushLog("I", fmt(arguments));
      orig.log.apply(console, arguments);
    };
    console.info = function () {
      pushLog("I", fmt(arguments));
      orig.info.apply(console, arguments);
    };
    console.warn = function () {
      pushLog("W", fmt(arguments));
      orig.warn.apply(console, arguments);
    };
    console.error = function () {
      pushError("console.error", fmt(arguments));
      orig.error.apply(console, arguments);
    };
  })();

  // ---------- Byte / UTF-8 / Base64 helpers ----------
  var encUtf8 = new TextEncoder();
  var decUtf8 = new TextDecoder("utf-8");

  function toUint8(data) {
    if (data == null) return new Uint8Array(0);
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return encUtf8.encode(String(data));
  }

  function bytesToBase64(u8) {
    var s = "";
    var chunk = 0x8000;
    for (var i = 0; i < u8.length; i += chunk) {
      s += String.fromCharCode.apply(null, Array.prototype.slice.call(u8.subarray(i, i + chunk)));
    }
    return btoa(s);
  }

  function base64ToBytes(b64) {
    var bin = atob(b64 || "");
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesToHex(u8) {
    var hex = "";
    for (var i = 0; i < u8.length; i++) {
      var h = u8[i].toString(16);
      hex += h.length === 1 ? "0" + h : h;
    }
    return hex;
  }

  // ---------- Pure JS Synchronous Crypto (MD5 / SHA-1 / SHA-256 / HMAC) ----------
  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }
  function rotl(x, n) {
    return (x << n) | (x >>> (32 - n));
  }

  var SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);

  function sha256Raw(bytes) {
    var l = bytes.length;
    var bitLen = l * 8;
    var paddedLen = ((l + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(paddedLen);
    buf.set(bytes, 0);
    buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Uint32Array(64);
    for (var off = 0; off < paddedLen; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (var i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, hh = h6, g0 = h7;
      for (var i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & hh);
        var t1 = (g0 + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        g0 = hh; hh = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + hh) >>> 0; h7 = (h7 + g0) >>> 0;
    }
    var out = new Uint8Array(32);
    var odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
    odv.setUint32(8, h2, false); odv.setUint32(12, h3, false);
    odv.setUint32(16, h4, false); odv.setUint32(20, h5, false);
    odv.setUint32(24, h6, false); odv.setUint32(28, h7, false);
    return out;
  }

  function sha1Raw(bytes) {
    var l = bytes.length;
    var bitLen = l * 8;
    var paddedLen = ((l + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(paddedLen);
    buf.set(bytes, 0);
    buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
    dv.setUint32(paddedLen - 4, bitLen >>> 0, false);

    var h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
    var w = new Uint32Array(80);
    for (var off = 0; off < paddedLen; off += 64) {
      for (var i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
      for (var i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1) >>> 0;
      var a = h0, b = h1, c = h2, d = h3, e = h4;
      for (var i = 0; i < 80; i++) {
        var f, k;
        if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
        else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
        else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
        else { f = b ^ c ^ d; k = 0xca62c1d6; }
        var tmp = (rotl(a, 5) + f + e + k + w[i]) >>> 0;
        e = d; d = c; c = rotl(b, 30) >>> 0; b = a; a = tmp;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
    }
    var out = new Uint8Array(20);
    var odv = new DataView(out.buffer);
    odv.setUint32(0, h0, false); odv.setUint32(4, h1, false);
    odv.setUint32(8, h2, false); odv.setUint32(12, h3, false); odv.setUint32(16, h4, false);
    return out;
  }

  function md5Raw(bytes) {
    var l = bytes.length;
    var bitLen = l * 8;
    var paddedLen = ((l + 9 + 63) >> 6) << 6;
    var buf = new Uint8Array(paddedLen);
    buf.set(bytes, 0);
    buf[l] = 0x80;
    var dv = new DataView(buf.buffer);
    dv.setUint32(paddedLen - 8, bitLen >>> 0, true);
    dv.setUint32(paddedLen - 4, Math.floor(bitLen / 0x100000000), true);
    var s = [
      7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,
      5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,
      4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,
      6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21,
    ];
    var K = new Uint32Array(64);
    for (var i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 0x100000000) >>> 0;
    var a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    for (var off = 0; off < paddedLen; off += 64) {
      var M = new Uint32Array(16);
      for (var i = 0; i < 16; i++) M[i] = dv.getUint32(off + i * 4, true);
      var A = a0, B = b0, C = c0, D = d0;
      for (var i = 0; i < 64; i++) {
        var F, gIdx;
        if (i < 16) { F = (B & C) | (~B & D); gIdx = i; }
        else if (i < 32) { F = (D & B) | (~D & C); gIdx = (5 * i + 1) % 16; }
        else if (i < 48) { F = B ^ C ^ D; gIdx = (3 * i + 5) % 16; }
        else { F = C ^ (B | ~D); gIdx = (7 * i) % 16; }
        F = (F + A + K[i] + M[gIdx]) >>> 0;
        A = D; D = C; C = B; B = (B + rotl(F, s[i])) >>> 0;
      }
      a0 = (a0 + A) >>> 0; b0 = (b0 + B) >>> 0; c0 = (c0 + C) >>> 0; d0 = (d0 + D) >>> 0;
    }
    var out = new Uint8Array(16);
    var odv = new DataView(out.buffer);
    odv.setUint32(0, a0, true); odv.setUint32(4, b0, true);
    odv.setUint32(8, c0, true); odv.setUint32(12, d0, true);
    return out;
  }

  function hmacSha256Raw(keyBytes, dataBytes) {
    var k = keyBytes.length > 64 ? sha256Raw(keyBytes) : keyBytes;
    var ipad = new Uint8Array(64), opad = new Uint8Array(64);
    for (var i = 0; i < 64; i++) {
      var kb = i < k.length ? k[i] : 0;
      ipad[i] = kb ^ 0x36;
      opad[i] = kb ^ 0x5c;
    }
    var inner = new Uint8Array(64 + dataBytes.length);
    inner.set(ipad, 0);
    inner.set(dataBytes, 64);
    var innerHash = sha256Raw(inner);
    var outer = new Uint8Array(64 + innerHash.length);
    outer.set(opad, 0);
    outer.set(innerHash, 64);
    return sha256Raw(outer);
  }

  function formatDigest(u8, enc) {
    var e = String(enc || "hex").toLowerCase();
    if (e === "buffer" || e === "arraybuffer") return u8.buffer.slice(0);
    if (e === "base64") return bytesToBase64(u8);
    return bytesToHex(u8);
  }

  // ---------- Virtual File System (app://, data://, tmp://, shared://) ----------
  function normalizeUri(raw) {
    var s = String(raw || "");
    if (s.indexOf("bundle://") === 0) s = "app://" + s.slice(9);
    var m = /^([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)(.*)$/.exec(s);
    var prefix = m ? m[1] : "data://";
    var body = m ? m[2] : s.replace(/^\/+/, "");
    var parts = body.split("/");
    var stack = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p || p === ".") continue;
      if (p === "..") stack.pop();
      else stack.push(p);
    }
    return { uri: prefix + stack.join("/"), scheme: prefix, rel: stack.join("/") };
  }

  function lsPrefix(scheme) {
    if (scheme === "storage://" || scheme === "shared://") {
      return "__of_sim_public_fs_v1:";
    }
    return "__of_sim_fs_v1:" + SIM.appId + ":";
  }

  function resolveGrantEntry(grantUri) {
    var s = String(grantUri || "");
    if (s.indexOf("grant://") !== 0) return null;
    var rest = s.slice(8);
    var tok = rest.split("/")[0];
    return tok ? SIM.uriGrants[tok] || null : null;
  }

  function seedDefaultPublicFiles() {
    try {
      var k = lsPrefix("storage://") + "storage://Documents/sample-novel.txt";
      if (!localStorage.getItem(k)) {
        var dirK = lsPrefix("storage://") + "storage://Documents";
        if (!localStorage.getItem(dirK)) {
          localStorage.setItem(dirK, JSON.stringify({ isDir: true, mtimeMs: Date.now(), size: 0 }));
        }
        var sampleText = "第一章 云端启程\n这是保存在词典笔 MTP 公共存储区 storage://Documents/sample-novel.txt 的示例文档。\n\n第二章 分片续读\n支持按 byteOffset 与 sha256 指纹持久化书架与阅读进度。\n";
        var b64 = bytesToBase64(encUtf8.encode(sampleText));
        localStorage.setItem(k, JSON.stringify({ isDir: false, b64: b64, mtimeMs: Date.now(), size: sampleText.length }));
      }
    } catch (_) {}
  }
  seedDefaultPublicFiles();

  function readVfsEntry(uri) {
    var norm = normalizeUri(uri);
    if (norm.scheme === "tmp://") {
      return SIM.tmpFs[norm.uri] || null;
    }
    if (norm.scheme === "grant://") {
      var ge = resolveGrantEntry(norm.uri);
      return ge ? readVfsEntry(ge.sourceUri) : null;
    }
    if (norm.scheme === "app://") {
      try {
        var xhr = new XMLHttpRequest();
        xhr.open("GET", "/__of_app__/" + norm.rel + "?v=" + Date.now(), false);
        xhr.overrideMimeType("text/plain; charset=x-user-defined");
        xhr.send(null);
        if (xhr.status >= 200 && xhr.status < 300) {
          var txt = xhr.responseText || "";
          var u8 = new Uint8Array(txt.length);
          for (var i = 0; i < txt.length; i++) u8[i] = txt.charCodeAt(i) & 0xff;
          return { isDir: false, b64: bytesToBase64(u8), mtimeMs: Date.now(), size: u8.length };
        }
      } catch (_) {}
      return null;
    }
    try {
      var raw = localStorage.getItem(lsPrefix(norm.scheme) + norm.uri);
      return raw ? JSON.parse(raw) : null;
    } catch (_) {
      return null;
    }
  }

  function writeVfsEntry(uri, rec) {
    var norm = normalizeUri(uri);
    if (norm.scheme === "tmp://") {
      SIM.tmpFs[norm.uri] = rec;
      return true;
    }
    if (norm.scheme === "grant://") {
      var ge = resolveGrantEntry(norm.uri);
      if (!ge || !ge.writable) return false;
      return writeVfsEntry(ge.sourceUri, rec);
    }
    if (norm.scheme === "app://") return false;
    try {
      localStorage.setItem(lsPrefix(norm.scheme) + norm.uri, JSON.stringify(rec));
      return true;
    } catch (_) {
      return false;
    }
  }

  function removeVfsEntry(uri) {
    var norm = normalizeUri(uri);
    var pfx = norm.uri.endsWith("://") ? norm.uri : norm.uri + "/";
    if (norm.scheme === "tmp://") {
      delete SIM.tmpFs[norm.uri];
      Object.keys(SIM.tmpFs).forEach(function (k) {
        if (k.indexOf(pfx) === 0) delete SIM.tmpFs[k];
      });
      return true;
    }
    if (norm.scheme === "app://" || norm.scheme === "grant://") return false;
    var lPfx = lsPrefix(norm.scheme);
    localStorage.removeItem(lPfx + norm.uri);
    var toDel = [];
    for (var i = 0; i < localStorage.length; i++) {
      var k = localStorage.key(i);
      if (k && k.indexOf(lPfx + pfx) === 0) toDel.push(k);
    }
    toDel.forEach(function (k) { localStorage.removeItem(k); });
    return true;
  }

  function ensureParents(uri) {
    var norm = normalizeUri(uri);
    if (!norm.rel || norm.scheme === "app://") return;
    var segs = norm.rel.split("/");
    for (var i = 1; i < segs.length; i++) {
      var dUri = norm.scheme + segs.slice(0, i).join("/");
      if (!readVfsEntry(dUri)) {
        writeVfsEntry(dUri, { isDir: true, mtimeMs: Date.now(), size: 0 });
      }
    }
  }

  function listVfsPrefix(dirUri) {
    var norm = normalizeUri(dirUri);
    var pfx = norm.uri.endsWith("://") ? norm.uri : norm.uri + "/";
    var out = [];
    var seen = Object.create(null);
    function collectKeys(keys) {
      keys.forEach(function (full) {
        if (full.indexOf(pfx) === 0 && full.length > pfx.length) {
          var rest = full.slice(pfx.length);
          var first = rest.split("/")[0];
          if (first && !seen[first]) {
            seen[first] = true;
            out.push(first);
          }
        }
      });
    }
    if (norm.scheme === "tmp://") {
      collectKeys(Object.keys(SIM.tmpFs));
    } else if (norm.scheme !== "app://") {
      var keys = [];
      var lPfx = lsPrefix(norm.scheme);
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(lPfx) === 0) keys.push(k.slice(lPfx.length));
      }
      collectKeys(keys);
    }
    return out.sort();
  }

  function collectAllVfsFiles(dirUri) {
    var norm = normalizeUri(dirUri);
    var pfx = norm.uri.endsWith("://") ? norm.uri : norm.uri + "/";
    var files = [];
    function scan(keys, getter) {
      keys.forEach(function (u) {
        if (u.indexOf(pfx) === 0 && u.length > pfx.length) {
          var rec = getter(u);
          if (rec && !rec.isDir) {
            files.push({ name: u.slice(pfx.length), b64: rec.b64 || "" });
          }
        }
      });
    }
    if (norm.scheme === "tmp://") {
      scan(Object.keys(SIM.tmpFs), function (u) { return SIM.tmpFs[u]; });
    } else if (norm.scheme !== "app://") {
      var lPfx = lsPrefix(norm.scheme);
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(lPfx) === 0) keys.push(k.slice(lPfx.length));
      }
      scan(keys, readVfsEntry);
    }
    return files;
  }

  var fsMod = {
    existsSync: function (uri) {
      var norm = normalizeUri(uri);
      if (norm.rel === "" && norm.scheme !== "app://") return true;
      return !!readVfsEntry(uri);
    },
    exists: function (uri) { return Promise.resolve(fsMod.existsSync(uri)); },
    mkdirSync: function (uri) {
      ensureParents(uri);
      return writeVfsEntry(uri, { isDir: true, mtimeMs: Date.now(), size: 0 });
    },
    mkdir: function (uri) { return Promise.resolve(fsMod.mkdirSync(uri)); },
    readFileSync: function (uri, opt) {
      var rec = readVfsEntry(uri);
      if (!rec || rec.isDir) return undefined;
      var u8 = base64ToBytes(rec.b64);
      var enc = typeof opt === "string" ? opt : opt && opt.encoding;
      if (enc === "binary" || enc === "arraybuffer" || enc === "buffer") {
        return u8.buffer.slice(0);
      }
      return decUtf8.decode(u8);
    },
    readFile: function (uri, opt) {
      var v = fsMod.readFileSync(uri, opt);
      return v === undefined ? Promise.reject(new Error("ENOENT: " + uri)) : Promise.resolve(v);
    },
    writeFileSync: function (uri, data, opt) {
      var append = opt === "a" || opt === "append" || (opt && opt.append);
      ensureParents(uri);
      var bytes = toUint8(data);
      if (append) {
        var prev = readVfsEntry(uri);
        if (prev && !prev.isDir) {
          var prevU8 = base64ToBytes(prev.b64);
          var merged = new Uint8Array(prevU8.length + bytes.length);
          merged.set(prevU8, 0);
          merged.set(bytes, prevU8.length);
          bytes = merged;
        }
      }
      return writeVfsEntry(uri, { isDir: false, b64: bytesToBase64(bytes), mtimeMs: Date.now(), size: bytes.length });
    },
    writeFile: function (uri, data, opt) { return Promise.resolve(fsMod.writeFileSync(uri, data, opt)); },
    statSync: function (uri) {
      var rec = readVfsEntry(uri);
      if (!rec) return null;
      return { size: rec.size || 0, mtimeMs: rec.mtimeMs || 0, isFile: !rec.isDir, isDirectory: !!rec.isDir };
    },
    stat: function (uri) {
      var s = fsMod.statSync(uri);
      return s ? Promise.resolve(s) : Promise.reject(new Error("ENOENT: " + uri));
    },
    readdirSync: function (uri) { return listVfsPrefix(uri); },
    readdir: function (uri) { return Promise.resolve(listVfsPrefix(uri)); },
    rmSync: function (uri) { return removeVfsEntry(uri); },
    rm: function (uri) { return Promise.resolve(removeVfsEntry(uri)); },
    unlinkSync: function (uri) { return removeVfsEntry(uri); },
    unlink: function (uri) { return Promise.resolve(removeVfsEntry(uri)); },
    renameSync: function (src, dst) {
      var rec = readVfsEntry(src);
      if (!rec) return false;
      ensureParents(dst);
      writeVfsEntry(dst, rec);
      removeVfsEntry(src);
      return true;
    },
    rename: function (src, dst) { return Promise.resolve(fsMod.renameSync(src, dst)); },
    copyFileSync: function (src, dst) {
      var rec = readVfsEntry(src);
      if (!rec || rec.isDir) return false;
      ensureParents(dst);
      return writeVfsEntry(dst, Object.assign({}, rec, { mtimeMs: Date.now() }));
    },
    copyFile: function (src, dst) { return Promise.resolve(fsMod.copyFileSync(src, dst)); },
    readRangeSync: function (uri, off, len) {
      var ab = fsMod.readFileSync(uri, "buffer");
      if (!(ab instanceof ArrayBuffer)) return undefined;
      var s = Math.max(0, Number(off) || 0);
      var e = len !== undefined ? Math.min(ab.byteLength, s + Math.max(0, Number(len))) : ab.byteLength;
      return ab.slice(s, e);
    },
    readRange: function (uri, off, len) {
      var r = fsMod.readRangeSync(uri, off, len);
      return r ? Promise.resolve(r) : Promise.reject(new Error("ENOENT: " + uri));
    },
    writeRangeSync: function (uri, off, data) {
      var o = Math.max(0, Number(off) || 0);
      var patch = toUint8(data);
      var ab = fsMod.readFileSync(uri, "buffer");
      var base = ab instanceof ArrayBuffer ? new Uint8Array(ab) : new Uint8Array(0);
      var out = new Uint8Array(Math.max(base.length, o + patch.length));
      out.set(base, 0);
      out.set(patch, o);
      fsMod.writeFileSync(uri, out);
      return patch.length;
    },
    statvfs: function (uri) {
      var total = 256 * 1024 * 1024;
      var used = 12 * 1024 * 1024;
      return { path: String(uri || "data://"), totalBytes: total, freeBytes: total - used, availableBytes: total - used, usedBytes: used };
    },
  };

  function kvKeyPrefix() { return "__of_sim_kv_v1:" + SIM.appId + ":"; }
  var storageMod = {
    getItemSync: function (k) { return localStorage.getItem(kvKeyPrefix() + k); },
    setItemSync: function (k, v) { localStorage.setItem(kvKeyPrefix() + k, String(v)); },
    removeItemSync: function (k) { localStorage.removeItem(kvKeyPrefix() + k); },
    clear: function () {
      var p = kvKeyPrefix();
      var dels = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(p) === 0) dels.push(k);
      }
      dels.forEach(function (k) { localStorage.removeItem(k); });
    },
    keysSync: function () {
      var p = kvKeyPrefix(), out = [];
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && k.indexOf(p) === 0) out.push(k.slice(p.length));
      }
      return out.sort();
    },
    getKeysSync: function () { return storageMod.keysSync(); },
    getItem: function (k) { return storageMod.getItemSync(k); },
    setItem: function (k, v) { storageMod.setItemSync(k, v); },
    removeItem: function (k) { storageMod.removeItemSync(k); },
    getAllKeys: function () { return storageMod.keysSync(); },
  };

  var cryptoMod = {
    md5: function (input) { return bytesToHex(md5Raw(toUint8(input))); },
    sha1: function (input, enc) { return formatDigest(sha1Raw(toUint8(input)), enc); },
    sha256: function (input, enc) { return formatDigest(sha256Raw(toUint8(input)), enc); },
    hmacSha256: function (key, data, enc) { return formatDigest(hmacSha256Raw(toUint8(key), toUint8(data)), enc); },
    randomBytes: function (n) {
      var u8 = new Uint8Array(Math.max(0, n | 0));
      g.crypto.getRandomValues(u8);
      return u8.buffer;
    },
    randomUUID: function () { return g.crypto.randomUUID(); },
    hashFile: function (uri, alg) {
      var ab = fsMod.readFileSync(uri, "buffer");
      if (!(ab instanceof ArrayBuffer)) return Promise.reject(new Error("ENOENT: " + uri));
      var a = String(alg || "sha256").toLowerCase();
      if (a === "md5") return Promise.resolve(cryptoMod.md5(ab));
      if (a === "sha1") return Promise.resolve(cryptoMod.sha1(ab, "hex"));
      return Promise.resolve(cryptoMod.sha256(ab, "hex"));
    },
    createHash: function (alg) {
      var chunks = [];
      return {
        update: function (chunk) { chunks.push(toUint8(chunk)); return this; },
        digest: function (enc) {
          var total = 0;
          chunks.forEach(function (c) { total += c.length; });
          var all = new Uint8Array(total), off = 0;
          chunks.forEach(function (c) { all.set(c, off); off += c.length; });
          var a = String(alg || "sha256").toLowerCase();
          if (a === "md5") return formatDigest(md5Raw(all), enc);
          if (a === "sha1") return formatDigest(sha1Raw(all), enc);
          return formatDigest(sha256Raw(all), enc);
        },
      };
    },
  };

  // ---------- In-browser SQLite3 engine (persists into VFS) ----------
  function splitSqlTopLevel(s) {
    var out = [], cur = "", inStr = false, qChar = "", depth = 0;
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (inStr) {
        cur += ch;
        if (ch === qChar && s[i + 1] !== qChar) inStr = false;
        else if (ch === qChar && s[i + 1] === qChar) { cur += s[++i]; }
      } else if (ch === "'" || ch === '"') {
        inStr = true; qChar = ch; cur += ch;
      } else if (ch === "(") { depth++; cur += ch; }
      else if (ch === ")") { depth = Math.max(0, depth - 1); cur += ch; }
      else if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function parseLiteral(tok) {
    var t = String(tok || "").trim();
    if (/^null$/i.test(t)) return null;
    if (/^true$/i.test(t)) return 1;
    if (/^false$/i.test(t)) return 0;
    if ((t[0] === "'" && t[t.length - 1] === "'") || (t[0] === '"' && t[t.length - 1] === '"')) {
      return t.slice(1, -1).replace(/''/g, "'");
    }
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    return t;
  }

  function createSqliteDb(dbPath, flags) {
    var memOnly = !dbPath || dbPath === ":memory:";
    var state = { tables: {} };
    if (!memOnly && fsMod.existsSync(dbPath)) {
      try {
        var parsed = JSON.parse(fsMod.readFileSync(dbPath, "utf8"));
        if (parsed && parsed.tables) state = parsed;
      } catch (_) {}
    }
    var txStack = [];
    var lastRowId = 0;
    var lastChanges = 0;

    function persist() {
      if (!memOnly && (flags & 6) !== 0 && txStack.length === 0) {
        fsMod.writeFileSync(dbPath, JSON.stringify(state));
      }
    }

    function runOne(sqlRaw, bindVal) {
      var sql = String(sqlRaw || "").trim().replace(/;+\s*$/, "");
      if (!sql) return { rows: [], changes: 0, lastInsertRowid: lastRowId };

      // Resolve placeholders from array or named object
      var pIdx = 0;
      function resolveToken(tok) {
        var t = tok.trim();
        if (t === "?") {
          return Array.isArray(bindVal) ? bindVal[pIdx++] : undefined;
        }
        if (/^[:@$][a-zA-Z0-9_]+$/.test(t) && bindVal && typeof bindVal === "object" && !Array.isArray(bindVal)) {
          var key = t.slice(1);
          return key in bindVal ? bindVal[key] : bindVal[t];
        }
        return parseLiteral(t);
      }

      if (/^BEGIN\b/i.test(sql)) {
        txStack.push({ name: "__tx__", snap: JSON.stringify(state) });
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }
      if (/^COMMIT\b/i.test(sql) || /^END\b/i.test(sql)) {
        txStack.pop();
        persist();
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }
      if (/^ROLLBACK\s+TO\b/i.test(sql)) {
        var mSp = /^ROLLBACK\s+TO\s+(?:SAVEPOINT\s+)?([a-zA-Z0-9_]+)/i.exec(sql);
        var target = mSp ? mSp[1] : "";
        for (var i = txStack.length - 1; i >= 0; i--) {
          if (!target || txStack[i].name === target) {
            state = JSON.parse(txStack[i].snap);
            txStack.length = i + 1;
            break;
          }
        }
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }
      if (/^ROLLBACK\b/i.test(sql)) {
        var snap = txStack.pop();
        if (snap) state = JSON.parse(snap.snap);
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }
      if (/^SAVEPOINT\s+([a-zA-Z0-9_]+)/i.test(sql)) {
        var spName = /^SAVEPOINT\s+([a-zA-Z0-9_]+)/i.exec(sql)[1];
        txStack.push({ name: spName, snap: JSON.stringify(state) });
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }
      if (/^RELEASE\s+(?:SAVEPOINT\s+)?([a-zA-Z0-9_]+)/i.test(sql)) {
        txStack.pop();
        persist();
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }

      var mCreate = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"']?([a-zA-Z0-9_]+)[`"']?\s*\(([\s\S]+)\)$/i.exec(sql);
      if (mCreate) {
        var tName = mCreate[1];
        if (!state.tables[tName]) {
          var cols = splitSqlTopLevel(mCreate[2]).map(function (c) {
            var name = c.trim().split(/\s+/)[0].replace(/[`"']/g, "");
            var pk = /PRIMARY\s+KEY/i.test(c);
            return { name: name, pk: pk };
          });
          state.tables[tName] = { cols: cols, rows: [], nextId: 1 };
          persist();
        }
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }

      var mDrop = /^DROP\s+TABLE\s+(?:IF\s+EXISTS\s+)?[`"']?([a-zA-Z0-9_]+)[`"']?$/i.exec(sql);
      if (mDrop) {
        delete state.tables[mDrop[1]];
        persist();
        return { rows: [], changes: 0, lastInsertRowid: lastRowId };
      }

      var mIns = /^INSERT\s+(OR\s+REPLACE\s+)?INTO\s+[`"']?([a-zA-Z0-9_]+)[`"']?\s*(?:\(([^)]+)\))?\s*VALUES\s*\(([\s\S]+)\)$/i.exec(sql);
      if (mIns) {
        var isReplace = Boolean(mIns[1]);
        var tbl = state.tables[mIns[2]];
        if (!tbl) throw new Error("no such table: " + mIns[2]);
        var colList = mIns[3]
          ? mIns[3].split(",").map(function (c) { return c.trim().replace(/[`"']/g, ""); })
          : tbl.cols.map(function (c) { return c.name; });
        var vals = splitSqlTopLevel(mIns[4]).map(resolveToken);
        var row = {};
        tbl.cols.forEach(function (c) { row[c.name] = null; });
        colList.forEach(function (cName, idx) { row[cName] = vals[idx] !== undefined ? vals[idx] : null; });
        var pkCol = tbl.cols.find(function (c) { return c.pk; });
        if (pkCol && (row[pkCol.name] === null || row[pkCol.name] === undefined)) {
          row[pkCol.name] = tbl.nextId++;
          lastRowId = row[pkCol.name];
        } else {
          lastRowId = tbl.nextId++;
        }
        if (isReplace && pkCol && row[pkCol.name] !== null && row[pkCol.name] !== undefined) {
          var existingIdx = tbl.rows.findIndex(function (r) { return r[pkCol.name] === row[pkCol.name]; });
          if (existingIdx >= 0) {
            tbl.rows[existingIdx] = row;
          } else {
            tbl.rows.push(row);
          }
        } else {
          tbl.rows.push(row);
        }
        lastChanges = 1;
        persist();
        return { rows: [], changes: 1, lastInsertRowid: lastRowId };
      }

      function compileWhere(whereExpr) {
        if (!whereExpr) return [];
        var conds = [];
        var parts = whereExpr.split(/\s+AND\s+/i);
        for (var i = 0; i < parts.length; i++) {
          var mEq = /^\s*[`"']?([a-zA-Z0-9_]+)[`"']?\s*=\s*(.+)\s*$/.exec(parts[i]);
          if (mEq) {
            conds.push({ col: mEq[1], expected: resolveToken(mEq[2]) });
          }
        }
        return conds;
      }

      function matchCompiledWhere(conds, row) {
        for (var i = 0; i < conds.length; i++) {
          if (row[conds[i].col] != conds[i].expected) return false;
        }
        return true;
      }

      var mSel = /^SELECT\s+([\s\S]+?)\s+FROM\s+[`"']?([a-zA-Z0-9_]+)[`"']?(?:\s+WHERE\s+([\s\S]+?))?(?:\s+ORDER\s+BY\s+([\s\S]+?))?(?:\s+LIMIT\s+(\d+))?$/i.exec(sql);
      if (mSel) {
        var tbl = state.tables[mSel[2]];
        if (!tbl) throw new Error("no such table: " + mSel[2]);
        var selConds = compileWhere(mSel[3]);
        var filtered = tbl.rows.filter(function (r) { return matchCompiledWhere(selConds, r); });
        if (mSel[4]) {
          var ord = mSel[4].trim().split(/\s+/);
          var okKey = ord[0].replace(/[`"']/g, "");
          var desc = ord[1] && /^DESC$/i.test(ord[1]);
          filtered.sort(function (a, b) {
            var av = a[okKey], bv = b[okKey];
            if (av === bv) return 0;
            return (av < bv ? -1 : 1) * (desc ? -1 : 1);
          });
        }
        if (mSel[5]) filtered = filtered.slice(0, Number(mSel[5]));
        var proj = mSel[1].trim();
        var mapped = filtered.map(function (r) {
          if (proj === "*") return Object.assign({}, r);
          var out = {};
          proj.split(",").forEach(function (c) {
            var k = c.trim().replace(/[`"']/g, "");
            out[k] = r[k];
          });
          return out;
        });
        return { rows: mapped, changes: 0, lastInsertRowid: lastRowId };
      }

      var mDel = /^DELETE\s+FROM\s+[`"']?([a-zA-Z0-9_]+)[`"']?(?:\s+WHERE\s+([\s\S]+))?$/i.exec(sql);
      if (mDel) {
        var tbl = state.tables[mDel[1]];
        if (!tbl) throw new Error("no such table: " + mDel[1]);
        var before = tbl.rows.length;
        var delConds = compileWhere(mDel[2]);
        tbl.rows = mDel[2] ? tbl.rows.filter(function (r) { return !matchCompiledWhere(delConds, r); }) : [];
        lastChanges = before - tbl.rows.length;
        persist();
        return { rows: [], changes: lastChanges, lastInsertRowid: lastRowId };
      }

      var mUpd = /^UPDATE\s+[`"']?([a-zA-Z0-9_]+)[`"']?\s+SET\s+([\s\S]+?)(?:\s+WHERE\s+([\s\S]+))?$/i.exec(sql);
      if (mUpd) {
        var tbl = state.tables[mUpd[1]];
        if (!tbl) throw new Error("no such table: " + mUpd[1]);
        var assigns = splitSqlTopLevel(mUpd[2]).map(function (a) {
          var eq = a.indexOf("=");
          return { k: a.slice(0, eq).trim().replace(/[`"']/g, ""), val: resolveToken(a.slice(eq + 1)) };
        });
        var updConds = compileWhere(mUpd[3]);
        var cnt = 0;
        tbl.rows.forEach(function (r) {
          if (matchCompiledWhere(updConds, r)) {
            assigns.forEach(function (a) { r[a.k] = a.val; });
            cnt++;
          }
        });
        lastChanges = cnt;
        persist();
        return { rows: [], changes: cnt, lastInsertRowid: lastRowId };
      }

      return { rows: [], changes: 0, lastInsertRowid: lastRowId };
    }

    return {
      exec: function (sql) {
        String(sql || "")
          .split(";")
          .map(function (s) { return s.trim(); })
          .filter(Boolean)
          .forEach(function (s) { runOne(s, undefined); });
        return true;
      },
      prepare: function (sql) {
        var bound = undefined, cursor = -1, cachedRows = null;
        return {
          bind: function (p) { bound = p; cachedRows = null; cursor = -1; return this; },
          step: function () {
            if (!cachedRows) cachedRows = runOne(sql, bound).rows;
            cursor++;
            return cursor < cachedRows.length;
          },
          row: function () { return cachedRows && cursor >= 0 ? cachedRows[cursor] || null : null; },
          get: function (p) {
            var rows = runOne(sql, arguments.length > 0 ? p : bound).rows;
            return rows[0] || null;
          },
          all: function (p) { return runOne(sql, arguments.length > 0 ? p : bound).rows; },
          run: function (p) {
            var r = runOne(sql, arguments.length > 0 ? p : bound);
            return { changes: r.changes, lastInsertRowid: r.lastInsertRowid };
          },
          reset: function () { cursor = -1; cachedRows = null; return this; },
          clearBindings: function () { bound = undefined; return this; },
          finalize: function () {},
          columnNameList: function () { return cachedRows && cachedRows[0] ? Object.keys(cachedRows[0]) : []; },
          bindParameterList: function () { return []; },
        };
      },
      close: function () { persist(); return true; },
    };
  }

  var sqliteMod = {
    open: function (dbPath, flags) {
      return createSqliteDb(String(dbPath || ":memory:"), flags == null ? 6 : Number(flags));
    },
  };

  // ---------- ZIP (delegates to Node /__of_api__/zip) ----------
  function callZipApi(payload) {
    return g.fetch("/__of_api__/zip", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(function (r) {
      if (!r.ok) throw new Error("ZIP bridge HTTP " + r.status);
      return r.json();
    });
  }

  var zipMod = {
    packDir: function (srcDirUri, destZipUri) {
      var entries = collectAllVfsFiles(srcDirUri);
      return callZipApi({ op: "pack", entries: entries }).then(function (res) {
        if (!res.ok) throw new Error(res.error || "packDir failed");
        var bytes = base64ToBytes(res.zipBase64);
        fsMod.writeFileSync(destZipUri, bytes);
        return { ok: true, fileCount: res.fileCount, byteSize: bytes.length };
      });
    },
    list: function (zipUri) {
      var ab = fsMod.readFileSync(zipUri, "buffer");
      if (!(ab instanceof ArrayBuffer)) return Promise.reject(new Error("ENOENT: " + zipUri));
      return callZipApi({ op: "list", zipBase64: bytesToBase64(new Uint8Array(ab)) }).then(function (res) {
        if (!res.ok) throw new Error(res.error || "zip.list failed");
        return res.entries || [];
      });
    },
    unzip: function (zipUri, destDirUri) {
      var ab = fsMod.readFileSync(zipUri, "buffer");
      if (!(ab instanceof ArrayBuffer)) return Promise.reject(new Error("ENOENT: " + zipUri));
      return callZipApi({ op: "extract", zipBase64: bytesToBase64(new Uint8Array(ab)) }).then(function (res) {
        if (!res.ok) throw new Error(res.error || "zip.unzip failed");
        (res.files || []).forEach(function (f) {
          var target = String(destDirUri).replace(/\/+$/, "") + "/" + f.name;
          fsMod.writeFileSync(target, base64ToBytes(f.b64));
        });
        return true;
      });
    },
  };
  zipMod.extract = zipMod.unzip;

  // ---------- HTTP Proxy (CORS-free via Node /__of_api__/http) ----------
  var activeAborts = Object.create(null);
  var reqSeq = 1;
  var httpMod = {
    request: function (opts) {
      return g.fetch("/__of_api__/http", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: opts.url,
          method: opts.method || "GET",
          headers: opts.headers || {},
          body: opts.body || opts.data,
          binary: opts.responseType === "arraybuffer",
        }),
      }).then(function (r) { return r.json(); }).then(function (res) {
        var data = res.bodyBase64 ? base64ToBytes(res.bodyBase64).buffer : (res.body || "");
        return { statusCode: res.status || 0, status: res.status || 0, headers: res.headers || {}, data: data, body: data };
      });
    },
    requestStream: function (opts, cbs) {
      var id = "simh_" + (reqSeq++);
      var ac = new AbortController();
      activeAborts[id] = ac;
      var callbacks = cbs || {};
      var promise = g.fetch("/__of_api__/http", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({
          url: opts.url,
          method: opts.method || "GET",
          headers: opts.headers || {},
          body: opts.body,
          stream: true,
        }),
      }).then(function (resp) {
        var hdrObj = {};
        resp.headers.forEach(function (v, k) {
          if (k.indexOf("x-of-upstream-") === 0) hdrObj[k.slice(14)] = v;
        });
        var st = Number(resp.headers.get("x-of-status") || resp.status || 200);
        if (callbacks.onHeaders) callbacks.onHeaders({ status: st, statusCode: st, ok: st >= 200 && st < 300, headers: hdrObj });
        var reader = resp.body.getReader();
        function pump() {
          return reader.read().then(function (step) {
            if (step.done) {
              delete activeAborts[id];
              var doneObj = { status: st, statusCode: st, ok: st >= 200 && st < 300, headers: hdrObj };
              if (callbacks.onComplete) callbacks.onComplete(doneObj);
              return doneObj;
            }
            if (callbacks.onChunk && step.value) {
              callbacks.onChunk(opts.binary === false ? decUtf8.decode(step.value, { stream: true }) : step.value.buffer);
            }
            return pump();
          });
        }
        return pump();
      }).catch(function (err) {
        delete activeAborts[id];
        var errObj = { status: 0, statusCode: 0, ok: false, aborted: ac.signal.aborted, error: err && err.message ? err.message : String(err) };
        if (callbacks.onError) callbacks.onError(errObj);
        throw err;
      });
      return {
        id: id,
        promise: promise,
        abort: function () { ac.abort(); delete activeAborts[id]; return true; },
      };
    },
    downloadToFile: function (opts) {
      var h = httpMod.requestStream({ url: opts.url, method: opts.method || "GET", headers: opts.headers || {}, binary: true }, {
        onComplete: function () {},
      });
      // Re-fetch buffered through non-streaming endpoint for simplicity & exact length
      var ac = new AbortController();
      activeAborts[h.id] = ac;
      var p = g.fetch("/__of_api__/http", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({ url: opts.url, method: opts.method || "GET", headers: opts.headers || {}, binary: true }),
      }).then(function (r) { return r.json(); }).then(function (res) {
        var u8 = res.bodyBase64 ? base64ToBytes(res.bodyBase64) : toUint8(res.body || "");
        var dest = opts.dest || opts.path || opts.filePath || "tmp://download.bin";
        fsMod.writeFileSync(dest, u8);
        if (typeof opts.onProgress === "function") opts.onProgress({ received: u8.length, total: u8.length, percent: 100 });
        return { ok: true, status: res.status || 200, statusCode: res.status || 200, path: dest, bytesWritten: u8.length };
      });
      return { id: h.id, promise: p, abort: function () { ac.abort(); return true; } };
    },
    abort: function (id) {
      if (activeAborts[id]) { activeAborts[id].abort(); delete activeAborts[id]; return true; }
      return false;
    },
  };

  // ---------- OpenFalcon Runtime & Inspector ----------
  function computeCaps(preset) {
    var caps = [
      "openfalcon", "spx", "virtual_fs", "fs", "sqlite", "zip", "zip.pack",
      "crypto", "crypto.sha256", "crypto.hmac", "http", "http.stream", "http.download",
      "kv", "canvas.2d", "canvas.framebuffer", "input.multitouch", "audio.sfx", "game.immersive",
      "grip.flip180", "clipboard", "wakelock", "dev.inspector", "dev.shell",
      "broadcast", "ime.prompt", "intent", "storage.public", "ai.aid", "soundPlayer", "media.session", "video",
    ];
    if (preset.supportsLeftHandMode) caps.push("hand.left");
    if (preset.maxIdleBackgroundApps > 0) caps.push("background.multiTask");
    if (preset.tier === "pro") {
      caps.push("gpu.gles2", "canvas.glesBatch");
    }
    if (preset.boardId !== "youdao-r3") {
      caps.push("runtime.native_game.v1");
    }
    caps.push("display.32bpp");
    return caps;
  }

  function inspectDomInternal() {
    var vp = document.getElementById("of-viewport");
    var p = SIM.preset || { width: 800, height: 254 };
    if (!vp) return { appId: SIM.appId, screenWidth: p.width, screenHeight: p.height, overflowNodes: [], root: null };
    var vpRect = vp.getBoundingClientRect();
    var scaleX = vpRect.width > 0 ? p.width / vpRect.width : 1;
    var scaleY = vpRect.height > 0 ? p.height / vpRect.height : 1;
    var overflowNodes = [];

    function walk(el, inScrollable) {
      var r = el.getBoundingClientRect();
      var x = Math.round((r.left - vpRect.left) * scaleX);
      var y = Math.round((r.top - vpRect.top) * scaleY);
      var w = Math.round(r.width * scaleX);
      var h = Math.round(r.height * scaleY);
      var isScroll = el.classList && (el.classList.contains("of-scroller-h") || el.classList.contains("of-scroller-v"));
      var ov = !inScrollable && (x + w > p.width + 2 || y + h > p.height + 2 || x < -2 || y < -2);
      var node = {
        tag: (el.getAttribute && el.getAttribute("data-of-tag")) || el.tagName.toLowerCase(),
        x: x, y: y, w: w, h: h,
        overflowX: x + w > p.width + 2,
        overflowY: y + h > p.height + 2,
        children: [],
      };
      if (ov && el !== vp) {
        overflowNodes.push({ tag: node.tag, x: x, y: y, w: w, h: h, _el: el });
      }
      var kids = el.children || [];
      for (var i = 0; i < kids.length; i++) {
        node.children.push(walk(kids[i], inScrollable || isScroll));
      }
      return node;
    }

    var rootEl = vp.firstElementChild;
    var root = rootEl ? walk(rootEl, false) : null;
    emitSimEvent("overflow", overflowNodes);
    return {
      appId: SIM.appId,
      screenWidth: p.width,
      screenHeight: p.height,
      overflowCount: overflowNodes.length,
      overflowNodes: overflowNodes.map(function (o) {
        return { tag: o.tag, x: o.x, y: o.y, w: o.w, h: o.h };
      }),
      root: root,
    };
  }

  function makeRuntimeInfo() {
    var p = SIM.preset || { boardId: "youdao-x3s", platformId: "x3s_platform", shortModel: "Youdao X3S", deviceModel: "Youdao X3S", width: 800, height: 254, tier: "pro", supportsLeftHandMode: true, jsHeapLimitMB: 96, maxIdleBackgroundApps: 2, imageCacheMaxMB: 32 };
    return {
      engine: "OpenFalcon",
      version: "0.4.0",
      apiLevel: 3,
      tier: p.tier,
      boardId: p.boardId,
      platformId: p.platformId,
      shortModel: p.shortModel,
      deviceModel: p.deviceModel,
      osName: "OpenFalcon Web Simulator",
      screenWidth: p.width,
      screenHeight: p.height,
      displayBpp: 32,
      supportsLeftHandMode: p.supportsLeftHandMode,
      gpuAccelerated: p.tier === "pro",
      renderer: "Web-Flexbox",
      maxIdleBackgroundApps: p.maxIdleBackgroundApps,
      jsHeapLimitBytes: p.jsHeapLimitMB * 1024 * 1024,
      imageCacheMaxBytes: p.imageCacheMaxMB * 1024 * 1024,
    };
  }

  var openfalconMod = {
    getRuntimeInfo: makeRuntimeInfo,
    hasCapability: function (cap) { return computeCaps(SIM.preset).indexOf(cap) >= 0; },
    getCapabilities: function () { return computeCaps(SIM.preset); },
    resolvePath: function (uri) { return String(uri || ""); },
    getClipboardText: function () { return SIM.clipboardText; },
    setClipboardText: function (txt) { SIM.clipboardText = String(txt || ""); return true; },
    clearClipboard: function () { SIM.clipboardText = ""; return true; },
    setKeepScreenOn: function (on) {
      SIM.keepScreenOn = Boolean(on);
      emitSimEvent("wakelock", SIM.keepScreenOn);
      return true;
    },
    isKeepScreenOn: function () { return SIM.keepScreenOn; },
    openIme: function (opts) {
      if (typeof SIM.hooks.openIme === "function") {
        return SIM.hooks.openIme(opts || {});
      }
      var res = g.prompt((opts && opts.placeholder) || "输入文本", (opts && opts.text) || "");
      return Promise.resolve({ confirmed: res !== null, text: res !== null ? res : "" });
    },
    getMemoryInfo: function () {
      var total = (SIM.preset && SIM.preset.tier === "lite" ? 128 : 1024) * 1024 * 1024;
      var pm = g.performance && g.performance.memory;
      var used = pm ? pm.usedJSHeapSize : 2.1 * 1024 * 1024;
      return {
        jsHeapUsedBytes: used,
        jsHeapLimitBytes: (SIM.preset ? SIM.preset.jsHeapLimitMB : 96) * 1024 * 1024,
        jsMallocSizeBytes: used,
        jsObjectCount: 4800,
        jsMemoryUsedCount: 22000,
        processRssBytes: 42 * 1024 * 1024,
        processVmBytes: 180 * 1024 * 1024,
        systemTotalBytes: total,
        systemAvailableBytes: Math.round(total * 0.45),
        deviceRamMb: Math.round(total / (1024 * 1024)),
      };
    },
    emitBroadcast: function (action, payload) {
      var list = (SIM.broadcastListeners[action] || []).concat(SIM.broadcastListeners["*"] || []);
      var msg = { action: action, senderAppId: SIM.appId, payload: payload, timestampMs: Date.now() };
      setTimeout(function () {
        list.forEach(function (entry) { try { entry.fn(msg); } catch (_) {} });
      }, 5);
      return true;
    },
    onBroadcast: function (action, fn) {
      var tok = Math.floor(Math.random() * 1e9);
      (SIM.broadcastListeners[action] = SIM.broadcastListeners[action] || []).push({ tok: tok, fn: fn });
      return tok;
    },
    offBroadcast: function (tokOrAction) {
      if (typeof tokOrAction === "string") delete SIM.broadcastListeners[tokOrAction];
      else Object.keys(SIM.broadcastListeners).forEach(function (k) {
        SIM.broadcastListeners[k] = SIM.broadcastListeners[k].filter(function (e) { return e.tok !== tokOrAction && e.fn !== tokOrAction; });
      });
    },
    installPackage: function (uri) {
      return { ok: true, appId: "sim.installed", uri: uri };
    },
    getAppLogs: function (opts) {
      var tail = (opts && opts.tail) || 100;
      var entries = SIM.logs.slice(-tail);
      if (opts && opts.clear) SIM.logs.length = 0;
      return { verbose: SIM.verboseLogs, entries: entries };
    },
    setVerboseLogs: function (v) { SIM.verboseLogs = Boolean(v); return SIM.verboseLogs; },
    getAppErrors: function (opts) {
      var tail = (opts && opts.tail) || 32;
      var entries = SIM.errors.slice(-tail);
      if (opts && opts.clear) SIM.errors.length = 0;
      return entries;
    },
    inspectAppDom: inspectDomInternal,
    captureViewport: function (outUri) {
      var p = SIM.preset || { width: 800, height: 254 };
      var c = document.createElement("canvas");
      c.width = p.width;
      c.height = p.height;
      var ctx2d = c.getContext("2d");
      if (ctx2d) {
        ctx2d.fillStyle = "#000000";
        ctx2d.fillRect(0, 0, p.width, p.height);
        ctx2d.fillStyle = "#FFFFFF";
        ctx2d.font = "16px sans-serif";
        ctx2d.fillText("OpenFalcon Web Simulator (" + p.shortModel + ")", 16, 28);
      }
      var dataUrl = c.toDataURL("image/png");
      var b64 = dataUrl.split(",")[1] || "";
      fsMod.writeFileSync(outUri, base64ToBytes(b64));
      return { ok: true, path: outUri, uri: outUri };
    },
    classifyShellRisk: function (command) {
      var cmd = String(command || "");
      if (/\b(?:of=\/dev\/(?:mmcblk|mtd)|flashcp|nandwrite|mtd_debug|mkfs|fdisk\s|parted\s)/i.test(cmd) ||
          /\brm\s+(?:[^\n]*\s)?(?:-[a-z]*r[a-z]*f|-[a-z]*f[a-z]*r|--no-preserve-root)[^\n]*\s+\/(?:\s|$)/i.test(cmd) ||
          /(?:pkill|killall|kill\s)[^\n]*(?:adbd|sshd|remote_debug)|rm\s[^\n]*\.adb_auth_verified/i.test(cmd)) {
        return {
          hazardous: true,
          lethal: true,
          category: /adbd|sshd/i.test(cmd) ? "adb_kill" : "boot_or_sys_mutation",
          target: cmd.slice(0, 120),
          reason: "Direct flash/partition mutation or recovery daemon termination risks permanent device bricking",
        };
      }
      if (/(?:evtest[^\n]*--grab|pkill|killall|insmod\s|rmmod\s|mount\s[^\n]*remount,rw|\/oem\/|\/etc\/|\/usr\/|\/boot\/)/i.test(cmd)) {
        return {
          hazardous: true,
          lethal: false,
          category: /(?:pkill|killall)/i.test(cmd) ? "runtime_kill" : "boot_or_sys_mutation",
          target: cmd.slice(0, 120),
          reason: "Modifying protected system files or core daemons risks black screen or boot failure",
        };
      }
      return { hazardous: false, lethal: false, category: "", target: "", reason: "" };
    },
    abortShell: function () { return true; },
    execShell: function (arg) {
      var cmd = typeof arg === "string" ? arg : String((arg && arg.command) || "");
      var perms = (SIM.manifest && SIM.manifest.openfalcon && SIM.manifest.openfalcon.permissions) || [];
      if (perms.indexOf("dev.shell") < 0) {
        var denied = Promise.resolve({
          ok: false, blocked: true, lethal: false, exitCode: 126, stdout: "",
          stderr: "permission denied: requires dev.shell", category: "shell_permission",
          guardrailReason: "Missing manifest permission: dev.shell", durationMs: 0,
        });
        denied.reqId = "sim_sh_denied";
        return denied;
      }
      var risk = openfalconMod.classifyShellRisk(cmd);
      if (risk.hazardous) {
        var blocked = Promise.resolve({
          ok: false, blocked: true, lethal: Boolean(risk.lethal), exitCode: 126, stdout: "",
          stderr: (risk.lethal ? "[OpenFalcon BrickGuard] Blocked lethal command: " : "[OpenFalcon Guardrail] Blocked: ") + risk.reason,
          category: risk.category, guardrailReason: risk.reason, durationMs: 1,
        });
        blocked.reqId = "sim_sh_blocked";
        return blocked;
      }
      var pPreset = SIM.preset || { shortModel: "P5", ramMB: 1024, platformId: "youdao-p5" };
      var arch = pPreset.shortModel === "R3" ? "armv7l GNU/Linux (uClibc-ng)" : "aarch64 GNU/Linux";
      var low = cmd.trim().toLowerCase();
      var out = "";
      if (low.indexOf("uname") >= 0) {
        out = "Linux youdao-" + String(pPreset.shortModel || "p5").toLowerCase() + " 4.19.161 #1 SMP PREEMPT " + arch + "\n";
      } else if (low.indexOf("free") >= 0) {
        var total = Number(pPreset.ramMB || 1024);
        var used = Math.round(total * 0.38);
        out = "              total        used        free      shared  buff/cache   available\n" +
              "Mem:          " + total + "         " + used + "         " + (total - used - 120) + "          12         120         " + (total - used) + "\n";
      } else if (low.indexOf("df") >= 0) {
        out = "Filesystem      Size  Used Avail Use% Mounted on\n" +
              "/dev/root       2.0G  1.4G  600M  70% /\n" +
              "/dev/mmcblk0p8   15G  2.1G   12.9G 14% /userdisk\n";
      } else if (low.indexOf("uptime") >= 0) {
        out = " 20:15:00 up 2:14,  load average: 0.32, 0.28, 0.21\n";
      } else if (low.indexOf("ps") >= 0) {
        out = "  PID USER     COMMAND\n    1 root     /sbin/init\n  412 root     /usr/bin/miniapp --platform openfalcon\n  438 root     /usr/bin/adbd\n  512 root     /userdisk/openfalcon/of-agent\n";
      } else if (low.indexOf("ip ") >= 0 || low.indexOf("ifconfig") >= 0) {
        out = "wlan0: <BROADCAST,MULTICAST,UP,LOWER_UP> inet 192.168.1.48/24\n";
      } else {
        out = "[Web-Sim Shell] executed: " + cmd + "\n";
      }
      var res = Promise.resolve({
        ok: true, blocked: false, lethal: false, exitCode: 0, stdout: out, stderr: "",
        truncated: false, timedOut: false, aborted: false, durationMs: 8,
      });
      res.reqId = "sim_sh_" + Date.now();
      return res;
    },
    getSystemSnapshot: function () {
      return {
        gripHand: SIM.gripHand,
        volume: 60,
        brightness: 70,
        shellMode: "openfalcon",
        unreadNotifications: 0,
        battery: { level: 92, charging: true },
        wifi: { enabled: true, connected: true, ssid: "Simulator-WiFi" },
        bluetooth: { supported: true, enabled: false, connected: false, deviceName: "", deviceMac: "" },
        audioRoute: { kind: "speaker", deviceName: "扬声器 (Sim)", btConnected: false, manualSpeakerOverride: false },
        mediaSession: Object.assign({}, SIM.mediaSession),
      };
    },
    updateMediaSession: function (meta) {
      if (!meta || typeof meta !== "object") return false;
      var ms = SIM.mediaSession;
      ms.active = true;
      ms.explicitSdk = true;
      ms.appId = SIM.appId;
      ms.appName = (SIM.manifest && SIM.manifest.appName) || SIM.appId;
      if (typeof meta.title === "string") ms.title = meta.title;
      if (typeof meta.artist === "string") ms.artist = meta.artist;
      if (typeof meta.coverUri === "string") ms.coverUri = meta.coverUri;
      if (typeof meta.durationMs === "number") ms.durationMs = Math.max(0, meta.durationMs);
      if (typeof meta.positionMs === "number") ms.positionMs = Math.max(0, meta.positionMs);
      if (typeof meta.rate === "number" && meta.rate > 0) ms.rate = meta.rate;
      if (typeof meta.playing === "boolean") ms.playing = meta.playing;
      if (typeof meta.paused === "boolean") ms.paused = meta.paused;
      else if (typeof meta.playing === "boolean") ms.paused = !meta.playing;
      emitSimEvent("mediaSession", Object.assign({}, ms));
      return true;
    },
    clearMediaSession: function () {
      SIM.mediaSession = {
        active: false, playing: false, paused: false,
        appId: "", appName: "", title: "", artist: "", coverUri: "",
        positionMs: 0, durationMs: 0, rate: 1, explicitSdk: false,
      };
      emitSimEvent("mediaSession", Object.assign({}, SIM.mediaSession));
      return true;
    },
    getMediaSession: function () {
      return Object.assign({}, SIM.mediaSession);
    },
    onMediaAction: function (fn) {
      SIM.mediaActionHandler = typeof fn === "function" ? fn : null;
    },
    dispatchMediaControl: function (action, seekMs) {
      var act = String(action || "toggle").toLowerCase();
      if (act === "toggle") {
        act = (SIM.mediaSession.playing && !SIM.mediaSession.paused) ? "pause" : "play";
      }
      var beforeAudioUuid = SIM._soundUuid || "";
      var beforeAudioPaused = SIM._soundAudio ? SIM._soundAudio.paused : true;
      if (typeof SIM.mediaActionHandler === "function") {
        try {
          SIM.mediaActionHandler(act, Number(seekMs) || 0);
        } catch (e) {
          pushError("onMediaAction", e && e.stack ? e.stack : String(e));
        }
      }
      var afterAudioUuid = SIM._soundUuid || "";
      var afterAudioPaused = SIM._soundAudio ? SIM._soundAudio.paused : true;
      var jsHandledAudio = (beforeAudioUuid !== afterAudioUuid) || (beforeAudioPaused !== afterAudioPaused);
      if (!jsHandledAudio && SIM._soundActive && soundPlayerMod) {
        if (act === "pause") soundPlayerMod.pause(afterAudioUuid);
        else if (act === "play") soundPlayerMod.resume(afterAudioUuid);
        else if (act === "stop") soundPlayerMod.stop(afterAudioUuid);
        else if (act === "seek") soundPlayerMod.seek(afterAudioUuid, Number(seekMs) || 0);
        return true;
      }
      if (!jsHandledAudio && SIM.activeVideoEl) {
        var v = SIM.activeVideoEl;
        if (act === "pause") v.pause();
        else if (act === "play") { v.play().catch(function () {}); }
        else if (act === "stop") { v.pause(); v.currentTime = 0; }
        else if (act === "seek") { v.currentTime = Math.max(0, (Number(seekMs) || 0) / 1000); }
        return true;
      }
      return true;
    },
    queryIntentHandlers: function (req) {
      var r = req || {};
      var action = String(r.action || "view").toLowerCase();
      var uri = String(r.uri || "");
      var ext = "";
      if (r.extension) ext = String(r.extension).toLowerCase();
      else if (uri) {
        var dot = uri.split("?")[0].lastIndexOf(".");
        if (dot > 0) ext = uri.split("?")[0].slice(dot).toLowerCase();
      }
      var handlers = [];
      var mfIntents = (SIM.manifest && SIM.manifest.openfalcon && SIM.manifest.openfalcon.intents) || [];
      if (Array.isArray(mfIntents) && mfIntents.length > 0) {
        for (var i = 0; i < mfIntents.length; i++) {
          var flt = mfIntents[i] || {};
          var acts = Array.isArray(flt.actions) ? flt.actions.map(function (a) { return String(a).toLowerCase(); }) : [];
          if (acts.length && acts.indexOf("*") < 0 && acts.indexOf(action) < 0) continue;
          var exts = Array.isArray(flt.extensions) ? flt.extensions.map(function (e) { return String(e).toLowerCase(); }) : [];
          if (exts.length && exts.indexOf("*") < 0 && ext && exts.indexOf(ext) < 0) continue;
          handlers.push({
            appid: SIM.appId,
            appName: (SIM.manifest && SIM.manifest.appName) || SIM.appId,
            icon: "",
            page: flt.page || "index",
            label: flt.label || "当前调试应用",
            priority: Number(flt.priority || 0),
            isDefault: Boolean(SIM.intentDefaults[action + ":" + (ext || "*")] === SIM.appId),
          });
          break;
        }
      }
      if (action === "pick") {
        handlers.push({
          appid: "org.openpen.sim.files",
          appName: "Web 模拟器文件选取器",
          icon: "",
          page: "index",
          label: "选择本地 / storage:// 文件",
          priority: 0,
          isDefault: false,
        });
      }
      return handlers;
    },
    startIntent: function (req) {
      var r = req || {};
      var action = String(r.action || "view").toLowerCase();
      var rawUri = String(r.uri || "");
      var outUri = rawUri;
      var uriScope = rawUri.indexOf("storage://") === 0 || rawUri.indexOf("shared://") === 0 ? "storage" : (rawUri ? "external" : "none");
      if (rawUri.indexOf("data://") === 0 || rawUri.indexOf("tmp://") === 0 || rawUri.indexOf("app://") === 0) {
        var tok = "simgrant_" + Math.random().toString(16).slice(2, 10);
        var fName = rawUri.split("/").pop() || "file";
        SIM.uriGrants[tok] = {
          token: tok,
          fileName: fName,
          sourceUri: rawUri,
          ownerAppId: SIM.appId,
          writable: Boolean(r.grantWrite) && rawUri.indexOf("app://") !== 0,
          allowPersist: Boolean(r.allowPersist !== false) && rawUri.indexOf("data://") === 0,
          persisted: false,
        };
        outUri = "grant://" + tok + "/" + fName;
        uriScope = rawUri.indexOf("data://") === 0 ? "grant" : "transient";
      }
      if (action === "pick" && (!r.targetAppId || r.targetAppId === "org.openpen.sim.files") && !r.includeSelf) {
        if (typeof SIM.hooks.pickIntentFile === "function") {
          return SIM.hooks.pickIntentFile(r);
        }
        return Promise.resolve({
          ok: true,
          targetAppId: "org.openpen.sim.files",
          uri: "storage://Documents/sample-novel.txt",
          uriScope: "storage",
          fileName: "sample-novel.txt",
          mimeType: "text/plain",
        });
      }
      var canHandleSelf = Boolean(r.includeSelf || r.targetAppId === SIM.appId);
      if (!canHandleSelf) {
        emitSimEvent("toast", "Web 模拟器暂未安装目标应用 (" + (r.targetAppId || action) + ")");
        return Promise.resolve({ ok: false, code: "NO_HANDLER", message: "No target handler in Web Simulator" });
      }
      var payload = {
        requestId: "sim-intent-" + Date.now(),
        callerAppId: SIM.appId,
        targetAppId: SIM.appId,
        targetPage: r.page || "index",
        action: action,
        uri: outUri,
        uriScope: uriScope,
        fileName: outUri.split("/").pop() || "",
        mimeType: r.mimeType || "text/plain",
        title: r.title || outUri.split("/").pop() || "Intent",
        extras: r.extras || {},
        expectResult: Boolean(r.expectResult),
        writableGrant: Boolean(r.grantWrite),
        timestampMs: Date.now(),
      };
      if (r.expectResult) {
        return new Promise(function (resolve) {
          SIM.pendingIntentResultResolve = resolve;
          g.__OF_SIM_INJECT_INTENT__(payload);
        });
      }
      g.__OF_SIM_INJECT_INTENT__(payload);
      return Promise.resolve({ ok: true, targetAppId: SIM.appId, uri: outUri, uriScope: uriScope });
    },
    consumeLaunchIntent: function () {
      var p = SIM.pendingIntent;
      SIM.pendingIntent = null;
      return p;
    },
    getLaunchIntent: function () {
      return SIM.pendingIntent || SIM.lastIntent || null;
    },
    onIntent: function (fn) {
      if (typeof fn !== "function") return 0;
      var tok = Math.floor(Math.random() * 1e9);
      SIM.intentListeners.push({ tok: tok, fn: fn });
      if (SIM.pendingIntent) {
        var p = SIM.pendingIntent;
        SIM.pendingIntent = null;
        try { fn(p); } catch (e) { pushError("onIntent", e && e.stack ? e.stack : String(e)); }
      }
      return tok;
    },
    offIntent: function (tokOrFn) {
      SIM.intentListeners = SIM.intentListeners.filter(function (e) {
        return e.tok !== tokOrFn && e.fn !== tokOrFn;
      });
    },
    finishIntentResult: function (res) {
      if (typeof SIM.pendingIntentResultResolve === "function") {
        var rfn = SIM.pendingIntentResultResolve;
        SIM.pendingIntentResultResolve = null;
        rfn(res || { ok: false, canceled: true, code: "CANCELED" });
        return true;
      }
      emitSimEvent("toast", "finishIntent: " + JSON.stringify(res || {}));
      return true;
    },
    persistUriPermission: function (uri) {
      var ge = resolveGrantEntry(uri);
      if (typeof uri === "string" && (uri.indexOf("storage://") === 0 || uri.indexOf("shared://") === 0)) return true;
      if (!ge || !ge.allowPersist) return false;
      ge.persisted = true;
      return true;
    },
    releaseUriPermission: function (uri) {
      var s = String(uri || "");
      if (s.indexOf("grant://") !== 0) return false;
      var tok = s.slice(8).split("/")[0];
      var existed = Boolean(SIM.uriGrants[tok]);
      delete SIM.uriGrants[tok];
      return existed;
    },
    getUriGrantInfo: function (uri) {
      var s = String(uri || "");
      if (s.indexOf("storage://") === 0 || s.indexOf("shared://") === 0) {
        return { valid: true, scope: "storage", writable: true, persisted: true, allowPersist: true };
      }
      var ge = resolveGrantEntry(s);
      if (!ge) return { valid: false };
      return {
        valid: true,
        scope: ge.allowPersist ? "grant" : "transient",
        fileName: ge.fileName,
        ownerAppId: ge.ownerAppId,
        writable: ge.writable,
        persisted: ge.persisted,
        allowPersist: ge.allowPersist,
      };
    },
    getIntentDefaults: function () { return Object.assign({}, SIM.intentDefaults); },
    clearIntentDefaults: function () { SIM.intentDefaults = Object.create(null); return true; },
    isIntentChooserActive: function () { return false; },
    cancelIntentChooser: function () { return false; },
    setImmersiveMode: function (on) {
      SIM.immersiveMode = Boolean(on);
      emitSimEvent("immersive", SIM.immersiveMode);
      return true;
    },
    isImmersiveMode: function () {
      return Boolean(SIM.immersiveMode);
    },
    sfxLoad: function (uri) { return sfxSimMod.load(uri); },
    sfxUnload: function (id) { return sfxSimMod.unload(id); },
    sfxPlay: function (id, opts) { return sfxSimMod.play(id, opts); },
    sfxStop: function (voiceId) { return sfxSimMod.stop(voiceId); },
    sfxTone: function (opts) { return sfxSimMod.tone(opts); },
  };

  var sfxSimMod = (function () {
    var nextId = 1;
    var nextVoice = 1;
    var loaded = Object.create(null);
    var activeVoices = Object.create(null);
    var audioCtx = null;
    function getCtx() {
      if (!audioCtx) {
        var Ctor = g.AudioContext || g.webkitAudioContext;
        if (Ctor) audioCtx = new Ctor();
      }
      if (audioCtx && audioCtx.state === "suspended" && audioCtx.resume) {
        audioCtx.resume().catch(function () {});
      }
      return audioCtx;
    }
    return {
      load: function (uri) {
        var id = nextId++;
        loaded[id] = resolveVirtualMediaUrl(uri);
        return id;
      },
      unload: function (id) {
        if (!loaded[id]) return false;
        delete loaded[id];
        return true;
      },
      play: function (id, opts) {
        var url = loaded[id];
        if (!url) return -1;
        var o = opts || {};
        var vId = nextVoice++;
        try {
          var a = new g.Audio(url);
          a.volume = Math.max(0, Math.min(1, typeof o.volume === "number" ? o.volume : 1));
          a.playbackRate = Math.max(0.25, Math.min(4, typeof o.rate === "number" ? o.rate : 1));
          a.loop = Boolean(o.loop);
          activeVoices[vId] = { stop: function () { try { a.pause(); } catch (_) {} } };
          a.onended = function () { delete activeVoices[vId]; };
          a.play().catch(function () {});
        } catch (_) {}
        return vId;
      },
      stop: function (voiceId) {
        if (voiceId === undefined || voiceId === null || voiceId < 0) {
          Object.keys(activeVoices).forEach(function (k) {
            try { activeVoices[k].stop(); } catch (_) {}
            delete activeVoices[k];
          });
          return true;
        }
        var v = activeVoices[voiceId];
        if (!v) return false;
        try { v.stop(); } catch (_) {}
        delete activeVoices[voiceId];
        return true;
      },
      tone: function (opts) {
        var o = opts || {};
        var freq = Math.max(20, Number(o.freqHz) || 440);
        var slideTo = Number(o.slideToHz) || 0;
        var durSec = Math.max(0.015, Math.min(3.0, (Number(o.durationMs) || 120) / 1000));
        var vol = Math.max(0.01, Math.min(1.0, Number(o.volume) || 0.35));
        var wave = String(o.wave || "square");
        var vId = nextVoice++;
        var ctx = getCtx();
        if (!ctx) return vId;
        var now = ctx.currentTime;
        var gain = ctx.createGain();
        gain.gain.setValueAtTime(vol * 0.4, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
        gain.connect(ctx.destination);
        var node = null;
        if (wave === "noise") {
          var len = Math.max(1, Math.floor(ctx.sampleRate * durSec));
          var buf = ctx.createBuffer(1, len, ctx.sampleRate);
          var ch = buf.getChannelData(0);
          for (var i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
          node = ctx.createBufferSource();
          node.buffer = buf;
          node.connect(gain);
        } else {
          node = ctx.createOscillator();
          node.type = (wave === "triangle" || wave === "sawtooth" || wave === "sine") ? wave : "square";
          node.frequency.setValueAtTime(freq, now);
          if (slideTo > 0) {
            node.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + durSec);
          }
          node.connect(gain);
        }
        activeVoices[vId] = { stop: function () { try { node.stop(); } catch (_) {} } };
        node.onended = function () { delete activeVoices[vId]; };
        node.start(now);
        node.stop(now + durSec + 0.01);
        return vId;
      },
    };
  })();

  function updateImplicitMediaSession(playing, paused, titleHint, posMs, durMs, rate) {
    var ms = SIM.mediaSession;
    ms.active = Boolean(playing || paused || ms.explicitSdk);
    ms.appId = SIM.appId;
    ms.appName = (SIM.manifest && SIM.manifest.appName) || SIM.appId;
    ms.playing = Boolean(playing);
    ms.paused = Boolean(paused);
    if (!ms.title && titleHint) ms.title = titleHint;
    if (typeof posMs === "number" && posMs >= 0) ms.positionMs = Math.round(posMs);
    if (typeof durMs === "number" && durMs > 0) ms.durationMs = Math.round(durMs);
    if (typeof rate === "number" && rate > 0) ms.rate = rate;
    if (!ms.active) {
      ms.title = ""; ms.artist = ""; ms.positionMs = 0; ms.durationMs = 0;
    }
    emitSimEvent("mediaSession", Object.assign({}, ms));
  }

  var soundListeners = Object.create(null);
  function emitSoundEv(evName, uuid, payload) {
    var list = soundListeners[evName];
    if (!list || !list.length) return;
    list.slice().forEach(function (fn) {
      try { fn(uuid, payload); } catch (e) { pushError("soundPlayer:" + evName, e); }
    });
  }

  var soundPlayerMod = (function () {
    var seq = 1;
    var masterVol = 1;
    var curAudio = null;
    var curUuid = "";
    var curSrc = "";
    var curLoop = false;
    var curRate = 1;
    var lastTimeEmitMs = 0;

    function syncAudioToSim() {
      SIM._soundAudio = curAudio;
      SIM._soundUuid = curUuid;
      SIM._soundActive = Boolean(curAudio && curUuid);
    }

    function stopCurrent() {
      if (curAudio) {
        try { curAudio.pause(); } catch (_) {}
        curAudio.onloadedmetadata = null;
        curAudio.ontimeupdate = null;
        curAudio.onended = null;
        curAudio.onerror = null;
        curAudio = null;
      }
      curUuid = "";
      curSrc = "";
      syncAudioToSim();
      updateImplicitMediaSession(false, false);
    }

    return {
      playFile: function (optsOrSrc, posMsArg, rateArg) {
        var opts = (typeof optsOrSrc === "string")
          ? { src: optsOrSrc, startPosition: posMsArg || 0, rate: rateArg || 1 }
          : (optsOrSrc || {});
        var rawSrc = opts.src || opts.url || opts.path || opts.filePath || opts.file || "";
        if (!rawSrc) {
          var errObj = { error: "empty audio source", message: "empty audio source" };
          if (typeof opts.fail === "function") opts.fail(errObj);
          return "";
        }
        stopCurrent();
        var resolved = resolveVirtualMediaUrl(rawSrc);
        var uuid = "sim-sp-" + (seq++);
        curUuid = uuid;
        curSrc = String(rawSrc);
        curLoop = Boolean(opts.loop);
        curRate = Math.max(0.25, Math.min(4.0, Number(opts.rate || 1) || 1));
        var vol = typeof opts.volume === "number" ? Math.max(0, Math.min(1, opts.volume > 1 ? opts.volume / 100 : opts.volume)) : masterVol;
        var a = new g.Audio(resolved);
        a.loop = curLoop;
        a.volume = vol;
        a.playbackRate = curRate;
        curAudio = a;
        syncAudioToSim();

        var startPosSec = Math.max(0, Number(opts.startPosition || opts.position || opts.startMs || 0) / 1000);
        var titleHint = String(rawSrc).indexOf("data:") === 0 ? "音频片段" : String(rawSrc).split("/").pop().split("?")[0];
        updateImplicitMediaSession(true, false, titleHint, startPosSec * 1000, 0, curRate);

        a.onloadedmetadata = function () {
          if (curUuid !== uuid) return;
          var durMs = isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration * 1000) : 0;
          if (startPosSec > 0 && a.duration > startPosSec) a.currentTime = startPosSec;
          updateImplicitMediaSession(!a.paused, a.paused, titleHint, a.currentTime * 1000, durMs, a.playbackRate);
          var payload = { uuid: uuid, id: uuid, durationMs: durMs, duration: durMs, position: Math.round(a.currentTime * 1000) };
          emitSoundEv("loadedmetadata", uuid, payload);
          emitSoundEv("info", uuid, payload);
        };
        a.ontimeupdate = function () {
          if (curUuid !== uuid) return;
          var now = Date.now();
          if (now - lastTimeEmitMs < 250) return;
          lastTimeEmitMs = now;
          var posMs = Math.round((a.currentTime || 0) * 1000);
          var durMs = isFinite(a.duration) && a.duration > 0 ? Math.round(a.duration * 1000) : 0;
          updateImplicitMediaSession(!a.paused, a.paused, titleHint, posMs, durMs, a.playbackRate);
          emitSoundEv("timeupdate", uuid, { uuid: uuid, id: uuid, position: posMs, positionMs: posMs, durationMs: durMs, duration: durMs });
        };
        a.onended = function () {
          if (curUuid !== uuid || curLoop) return;
          var posMs = Math.round((a.currentTime || 0) * 1000);
          curUuid = "";
          curAudio = null;
          syncAudioToSim();
          updateImplicitMediaSession(false, false);
          emitSoundEv("playFinished", uuid, { uuid: uuid, id: uuid, position: posMs, state: "stopped" });
        };
        a.onerror = function () {
          if (curUuid !== uuid) return;
          curUuid = "";
          curAudio = null;
          syncAudioToSim();
          updateImplicitMediaSession(false, false);
          emitSoundEv("playError", uuid, { uuid: uuid, id: uuid, state: "error", error: "audio decode failed", message: "audio decode failed" });
        };

        var p = a.play();
        if (p && typeof p.then === "function") {
          p.then(function () {
            if (typeof opts.success === "function") opts.success(uuid);
          }).catch(function (err) {
            var msg = (err && err.message) || "audio play rejected";
            if (typeof opts.fail === "function") opts.fail({ error: msg, message: msg });
          });
        } else {
          if (typeof opts.success === "function") opts.success(uuid);
        }
        return uuid;
      },
      play: function (a, b, c) { return this.playFile(a, b, c); },
      playUrl: function (a, b, c) { return this.playFile(a, b, c); },
      start: function (a, b, c) { return this.playFile(a, b, c); },
      pause: function (uuid) {
        if (!curAudio || (uuid && uuid !== curUuid)) return false;
        curAudio.pause();
        var durMs = isFinite(curAudio.duration) ? Math.round(curAudio.duration * 1000) : 0;
        updateImplicitMediaSession(false, true, "", Math.round((curAudio.currentTime || 0) * 1000), durMs, curAudio.playbackRate);
        return true;
      },
      resume: function (uuid) {
        if (!curAudio || (uuid && uuid !== curUuid)) return false;
        curAudio.play().catch(function () {});
        var durMs = isFinite(curAudio.duration) ? Math.round(curAudio.duration * 1000) : 0;
        updateImplicitMediaSession(true, false, "", Math.round((curAudio.currentTime || 0) * 1000), durMs, curAudio.playbackRate);
        return true;
      },
      stop: function (uuid) {
        if (!curAudio || (uuid && uuid !== curUuid)) return false;
        stopCurrent();
        return true;
      },
      seek: function (uuidOrPos, maybePos) {
        if (!curAudio) return false;
        var posMs = typeof uuidOrPos === "number" ? uuidOrPos : Number(maybePos || 0);
        curAudio.currentTime = Math.max(0, posMs / 1000);
        return true;
      },
      seekTo: function (a, b) { return this.seek(a, b); },
      setRate: function (uuidOrRate, maybeRate) {
        var r = typeof uuidOrRate === "number" ? uuidOrRate : Number(maybeRate || 1);
        curRate = Math.max(0.25, Math.min(4.0, r || 1));
        if (curAudio) curAudio.playbackRate = curRate;
        return Boolean(curAudio);
      },
      setPlaybackRate: function (a, b) { return this.setRate(a, b); },
      setSpeed: function (a, b) { return this.setRate(a, b); },
      setLoop: function (uuidOrLoop, maybeLoop) {
        var lp = typeof uuidOrLoop === "boolean" ? uuidOrLoop : Boolean(maybeLoop);
        curLoop = lp;
        if (curAudio) curAudio.loop = lp;
        return Boolean(curAudio);
      },
      setVolume: function (v) {
        var nv = Number(v);
        if (!isFinite(nv)) nv = 1;
        masterVol = Math.max(0, Math.min(1, nv > 1 ? nv / 100 : nv));
        if (curAudio) curAudio.volume = masterVol;
        return true;
      },
      getVolume: function () { return masterVol; },
      isPlaying: function () { return Boolean(curAudio && !curAudio.paused); },
      getPosition: function () { return curAudio ? Math.round((curAudio.currentTime || 0) * 1000) : 0; },
      getCurrentTime: function () { return this.getPosition(); },
      getDuration: function () { return (curAudio && isFinite(curAudio.duration)) ? Math.round(curAudio.duration * 1000) : 0; },
      getStatus: function () {
        return {
          active: Boolean(curAudio && curUuid),
          playing: Boolean(curAudio && !curAudio.paused),
          paused: Boolean(curAudio && curAudio.paused),
          loop: curLoop,
          uuid: curUuid,
          appid: SIM.appId,
          source: curSrc.indexOf("data:") === 0 ? "data:audio/*" : curSrc,
          positionMs: curAudio ? Math.round((curAudio.currentTime || 0) * 1000) : 0,
          durationMs: (curAudio && isFinite(curAudio.duration)) ? Math.round(curAudio.duration * 1000) : 0,
          rate: curRate,
          volume: masterVol,
        };
      },
      getState: function () { return this.getStatus(); },
      on: function (ev, fn) {
        if (typeof fn !== "function") return;
        (soundListeners[ev] = soundListeners[ev] || []).push(fn);
      },
      off: function (ev, fn) {
        if (!soundListeners[ev]) return;
        soundListeners[ev] = soundListeners[ev].filter(function (f) { return f !== fn; });
      },
    };
  })();

  var scanMod = {
    on: function (ev, fn) {
      if (ev === "scanResult" || ev === "scan" || ev === "result") SIM.scanListeners.push(fn);
    },
    off: function (_ev, fn) {
      SIM.scanListeners = SIM.scanListeners.filter(function (f) { return f !== fn; });
    },
  };

  var NATIVE_MODULES = {
    openfalcon: openfalconMod,
    "@openfalcon/runtime": openfalconMod,
    fs: fsMod,
    storage: storageMod,
    kv: storageMod,
    system_kv: storageMod,
    crypto: cryptoMod,
    sqlite3: sqliteMod,
    zip: zipMod,
    http: httpMod,
    "$http": httpMod,
    fetch: httpMod,
    ocr: scanMod,
    scan: scanMod,
    soundPlayer: soundPlayerMod,
    sound_player: soundPlayerMod,
    audioPlayer: soundPlayerMod,
    mediaPlayer: soundPlayerMod,
    dlink: {
      startIntent: function (req) { return openfalconMod.startIntent(req); },
      open: function (req) { return openfalconMod.startIntent(req); },
      queryHandlers: function (req) { return openfalconMod.queryIntentHandlers(req); },
    },
    global: {
      startTextEdit: function (opts, cb) {
        openfalconMod.openIme(opts).then(function (res) {
          if (typeof cb === "function") {
            cb("sim-ime", JSON.stringify({ text: res.text, editConfirmed: res.confirmed, editCanceled: !res.confirmed }));
          }
        });
      },
      getGripHand: function () { return SIM.gripHand; },
      setGripHand: function (h) { SIM.gripHand = h === "left" ? "left" : "right"; emitSimEvent("grip", SIM.gripHand); },
    },
    systemInfo: { getGripHand: function () { return SIM.gripHand; } },
    batteryInfo: { getBatteryInfo: function () { return { level: 92, charging: true }; } },
    wifi: { getStatus: function () { return { enabled: true, connected: true, ssid: "Simulator-WiFi" }; } },
    volume: { getVolume: function () { return 60; }, setVolume: function () {} },
    brightness: { getBrightness: function () { return 70; }, setBrightness: function () {} },
    pm: {
      getInstalledPackages: function () { return [{ appid: SIM.appId, appName: SIM.manifest.appName || SIM.appId, version: SIM.manifest.version || "1.0.0" }]; },
      startApp: function (id, page) { emitSimEvent("toast", "模拟启动应用: " + id + " (" + (page || "index") + ")"); },
    },
    am: { startApp: function (id, page) { emitSimEvent("toast", "模拟启动应用: " + id + " (" + (page || "index") + ")"); } },
  };
  g.__OF_NATIVE_MODULES__ = NATIVE_MODULES;
  g.__openfalcon__ = openfalconMod;
  g.require = function (name) {
    return NATIVE_MODULES[name] || {};
  };

  // ---------- Strip-CSS -> Browser CSS Translation ----------
  function convertLengthVal(val) {
    if (typeof val === "number") return val + "px";
    var s = String(val);
    s = s.replace(/(-?\d+(?:\.\d+)?)spx\b/g, "calc(var(--of-spx) * $1)");
    s = s.replace(/(-?\d+(?:\.\d+)?)rpx\b/g, "calc(var(--of-rpx) * $1)");
    return s;
  }

  function translateStripStyle(obj) {
    if (!obj || typeof obj !== "object") return {};
    var out = {};
    var keys = Object.keys(obj);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = obj[k];
      if (v === undefined || v === null) continue;
      if (k === "paddingHorizontal") {
        var ph = convertLengthVal(v);
        out.paddingLeft = ph; out.paddingRight = ph;
      } else if (k === "paddingVertical") {
        var pv = convertLengthVal(v);
        out.paddingTop = pv; out.paddingBottom = pv;
      } else if (k === "marginHorizontal") {
        var mh = convertLengthVal(v);
        out.marginLeft = mh; out.marginRight = mh;
      } else if (k === "marginVertical") {
        var mv = convertLengthVal(v);
        out.marginTop = mv; out.marginBottom = mv;
      } else if (k === "lines" || k === "maxLines" || k === "webkitLineClamp") {
        var n = Number(v);
        if (n > 0) {
          out.display = "-webkit-box";
          out.webkitBoxOrient = "vertical";
          out.webkitLineClamp = String(n);
          out.overflow = "hidden";
          out.textOverflow = "ellipsis";
        }
      } else if (k === "lineHeight") {
        out.lineHeight = typeof v === "number" ? String(v) : convertLengthVal(v);
      } else if (k === "flex" || k === "flexGrow" || k === "flexShrink" || k === "opacity" || k === "zIndex" || k === "fontWeight") {
        out[k] = String(v);
      } else {
        out[k] = convertLengthVal(v);
      }
    }
    return out;
  }

  function inferDataMime(pathStr) {
    var s = String(pathStr || "").toLowerCase().split("?")[0];
    if (s.endsWith(".mp4") || s.endsWith(".m4v")) return "video/mp4";
    if (s.endsWith(".webm")) return "video/webm";
    if (s.endsWith(".mp3")) return "audio/mpeg";
    if (s.endsWith(".wav")) return "audio/wav";
    if (s.endsWith(".ogg")) return "audio/ogg";
    if (s.endsWith(".flac")) return "audio/flac";
    if (s.endsWith(".m4a")) return "audio/mp4";
    if (s.endsWith(".webp")) return "image/webp";
    if (s.endsWith(".gif")) return "image/gif";
    if (s.endsWith(".jpg") || s.endsWith(".jpeg")) return "image/jpeg";
    return "image/png";
  }

  function resolveVirtualMediaUrl(src) {
    var s = String(src || "");
    if (s.indexOf("bundle://") === 0) {
      return "/__of_app__/" + s.slice(9).replace(/^\/+/, "");
    }
    if (s.indexOf("app://") === 0) {
      return "/__of_app__/" + s.slice(6).replace(/^\/+/, "");
    }
    if (s.indexOf("data://") === 0 || s.indexOf("tmp://") === 0 || s.indexOf("shared://") === 0) {
      if (SIM.blobUrls[s]) return SIM.blobUrls[s];
      var rec = readVfsEntry(s);
      if (rec && rec.b64) {
        var url = "data:" + inferDataMime(s) + ";base64," + rec.b64;
        SIM.blobUrls[s] = url;
        return url;
      }
    }
    return s;
  }

  // ---------- Vue 2 Integration & Mounting ----------
  function configureVueRuntime(Vue) {
    if (Vue.__ofConfigured) return;
    Vue.__ofConfigured = true;

    Vue.config.productionTip = false;
    Vue.config.devtools = false;
    Vue.config.errorHandler = function (err, _vm, info) {
      pushError("Vue:" + info, err && err.stack ? err.stack : String(err));
    };

    var origRender = Vue.prototype._render;
    function lookupClassStyle(vm, clsName) {
      var merged = {};
      var chain = [];
      var cur = vm;
      while (cur) { chain.unshift(cur); cur = cur.$parent; }
      for (var i = 0; i < chain.length; i++) {
        var sm = chain[i].$options && chain[i].$options.style;
        if (sm && sm[clsName]) Object.assign(merged, sm[clsName]);
      }
      return merged;
    }

    function normalizeElementArgs(vm, tag, data) {
      if (typeof tag !== "string") return { tag: tag, data: data };
      // Skip Vue registered component tags cleanly
      if (vm.$options && vm.$options.components && (vm.$options.components[tag] || vm.$options.components[tag.replace(/-([a-z])/g, function(_, c){ return c.toUpperCase(); })])) {
        return { tag: tag, data: data };
      }

      var d = data ? Object.assign({}, data) : {};
      var rawStatic = Array.isArray(d.staticClass) ? d.staticClass.join(" ") : (d.staticClass || "");
      var baseClasses = [];
      var outTag = tag;
      d.attrs = d.attrs ? Object.assign({}, d.attrs) : {};
      d.attrs["data-of-tag"] = tag;

      if (tag === "text") {
        outTag = "div";
        baseClasses.push("of-text");
      } else if (tag === "scroller") {
        outTag = "div";
        var dir = d.attrs.scrollDirection || "vertical";
        baseClasses.push("of-scroller", dir === "horizontal" ? "of-scroller-h" : "of-scroller-v");
      } else if (tag === "image" || tag === "img") {
        outTag = "img";
        baseClasses.push("of-image");
        if (d.attrs.src) d.attrs.src = resolveVirtualMediaUrl(d.attrs.src);
        var resz = d.attrs.resize || "contain";
        d.style = Object.assign({ objectFit: resz === "stretch" ? "fill" : resz }, d.style || {});
      } else if (tag === "video") {
        outTag = "video";
        baseClasses.push("of-video");
        var rawVidSrc = d.attrs.src || "";
        if (rawVidSrc) d.attrs.src = resolveVirtualMediaUrl(rawVidSrc);
        if (d.attrs.poster) d.attrs.poster = resolveVirtualMediaUrl(d.attrs.poster);
        d.attrs.playsinline = true;
        var vResz = d.attrs.resize || "contain";
        d.style = Object.assign({ objectFit: vResz === "stretch" ? "fill" : vResz }, d.style || {});
        var prevHook = d.hook || {};
        var origInsert = prevHook.insert;
        d.hook = Object.assign({}, prevHook, {
          insert: function (vnode) {
            if (typeof origInsert === "function") origInsert(vnode);
            var el = vnode && vnode.elm;
            if (!el || el._ofVideoHooked) return;
            el._ofVideoHooked = true;
            SIM.activeVideoEl = el;
            var titleHint = String(rawVidSrc || "").split("/").pop().split("?")[0] || "视频播放";
            function emitCustom(evName, detail) {
              var ev = new CustomEvent(evName, { detail: detail });
              if (detail && typeof detail === "object") Object.assign(ev, detail);
              el.dispatchEvent(ev);
            }
            var origPlay = el.play.bind(el);
            el.play = function (posSec) {
              if (typeof posSec === "number" && isFinite(posSec) && posSec > 0) el.currentTime = posSec;
              return origPlay().catch(function (err) {
                emitCustom("error", { code: -1, msg: (err && err.message) || "video play blocked" });
              });
            };
            el.resume = function () { return el.play(); };
            el.stop = function () {
              el.pause();
              el.currentTime = 0;
              updateImplicitMediaSession(false, false);
              emitCustom("state", { state: 1 });
            };
            el.seekto = function (sec) { el.currentTime = Math.max(0, Number(sec) || 0); };
            el.seek = el.seekto;
            el.setRate = function (r) {
              var nr = Math.max(0.5, Math.min(2.0, Number(r) || 1));
              el.playbackRate = nr;
            };
            el.getRate = function () { return el.playbackRate || 1; };
            el.addEventListener("loadedmetadata", function () {
              var dur = Math.round(el.duration || 0);
              emitCustom("info", { duration: dur, width: el.videoWidth || 0, height: el.videoHeight || 0 });
            });
            el.addEventListener("play", function () {
              SIM.activeVideoEl = el;
              updateImplicitMediaSession(true, false, titleHint, (el.currentTime || 0) * 1000, (el.duration || 0) * 1000, el.playbackRate || 1);
              emitCustom("state", { state: 4 });
            });
            el.addEventListener("pause", function () {
              if (el.ended) return;
              updateImplicitMediaSession(false, true, titleHint, (el.currentTime || 0) * 1000, (el.duration || 0) * 1000, el.playbackRate || 1);
              emitCustom("state", { state: 3 });
            });
            el.addEventListener("timeupdate", function () {
              var posSec = Math.floor(el.currentTime || 0);
              updateImplicitMediaSession(!el.paused, el.paused, titleHint, (el.currentTime || 0) * 1000, (el.duration || 0) * 1000, el.playbackRate || 1);
              emitCustom("position", { position: posSec });
            });
            el.addEventListener("ended", function () {
              updateImplicitMediaSession(false, false);
              emitCustom("state", { state: 1 });
              emitCustom("complete", {});
            });
            el.addEventListener("error", function () {
              updateImplicitMediaSession(false, false);
              emitCustom("error", { code: -1, msg: "video playback error" });
            });
          },
          destroy: function () {
            if (typeof prevHook.destroy === "function") prevHook.destroy.apply(this, arguments);
          },
        });
      } else if (tag === "div" || tag === "cell" || tag === "list" || tag === "header") {
        outTag = "div";
        baseClasses.push("of-box");
      }

      // Collect class names to lookup in $options.style
      var clsList = rawStatic ? rawStatic.split(/\s+/).filter(Boolean) : [];
      if (typeof d.class === "string") clsList = clsList.concat(d.class.split(/\s+/).filter(Boolean));
      else if (Array.isArray(d.class)) {
        d.class.forEach(function (item) {
          if (typeof item === "string") clsList.push(item);
          else if (item && typeof item === "object") {
            Object.keys(item).forEach(function (k) { if (item[k]) clsList.push(k); });
          }
        });
      } else if (d.class && typeof d.class === "object") {
        Object.keys(d.class).forEach(function (k) { if (d.class[k]) clsList.push(k); });
      }

      var resolvedFromMap = {};
      for (var c = 0; c < clsList.length; c++) {
        Object.assign(resolvedFromMap, lookupClassStyle(vm, clsList[c]));
      }
      var inlineMerged = Object.assign(
        {},
        translateStripStyle(resolvedFromMap),
        Array.isArray(d.style)
          ? Object.assign.apply(null, [{}].concat(d.style.map(translateStripStyle)))
          : translateStripStyle(d.style || {})
      );
      d.style = inlineMerged;
      d.staticClass = (baseClasses.join(" ") + (rawStatic ? " " + rawStatic : "")).trim();
      return { tag: outTag, data: d };
    }

    Vue.prototype._render = function () {
      var vm = this;
      if (!vm._ofSimWrapped && typeof vm._c === "function") {
        var origC = vm._c;
        vm._c = function (a, b, c, d) {
          if (typeof a === "string" && (Array.isArray(b) || typeof b === "string" || b == null)) {
            d = c; c = b; b = {};
          }
          var norm = normalizeElementArgs(vm, a, b);
          return origC.call(vm, norm.tag, norm.data, c, d);
        };
        var origDollarC = vm.$createElement;
        vm.$createElement = function (a, b, c, d) {
          if (typeof a === "string" && (Array.isArray(b) || typeof b === "string" || b == null)) {
            d = c; c = b; b = {};
          }
          var norm = normalizeElementArgs(vm, a, b);
          return origDollarC.call(vm, norm.tag, norm.data, c, d);
        };
        vm._ofSimWrapped = true;
      }
      return origRender.call(vm);
    };
  }

  g.__OF_SIM_BOOT__ = async function (config) {
    SIM.preset = config.preset;
    SIM.manifest = config.manifest || {};
    SIM.appId = SIM.manifest.appid || "org.openpen.app";
    SIM.designHeight = (SIM.manifest.openfalcon && SIM.manifest.openfalcon.designHeight) || 240;
    SIM.immersiveMode = Boolean(SIM.manifest.openfalcon && SIM.manifest.openfalcon.immersive);
    SIM.falconListeners = Object.create(null);

    if (g.CanvasRenderingContext2D && !g.CanvasRenderingContext2D.prototype.__ofPatched) {
      g.CanvasRenderingContext2D.prototype.__ofPatched = true;
      g.CanvasRenderingContext2D.prototype.putRgbaBuffer = function (dataOrBuf, width, height, dx, dy) {
        if (!dataOrBuf) return;
        var w = Math.max(1, Math.floor(Number(width) || 1));
        var h = Math.max(1, Math.floor(Number(height) || 1));
        var bytes = dataOrBuf instanceof ArrayBuffer ? new Uint8Array(dataOrBuf) : dataOrBuf;
        var imgData = this.createImageData(w, h);
        var copyLen = Math.min(imgData.data.length, bytes.length);
        imgData.data.set(bytes.subarray(0, copyLen));
        this.putImageData(imgData, Number(dx) || 0, Number(dy) || 0);
      };
    }

    var Vue = g.Vue;
    configureVueRuntime(Vue);

    g.$falcon = {
      env: {
        platform: SIM.preset.platformId,
        deviceModel: SIM.preset.deviceModel,
        osName: "OpenFalcon Web Simulator",
        screenWidth: SIM.preset.width,
        screenHeight: SIM.preset.height,
      },
      storage: storageMod,
      jsapi: NATIVE_MODULES,
      App: function () {},
      $appid: SIM.appId,
      on: function (ev, fn) {
        if (typeof fn !== "function") return;
        (SIM.falconListeners[ev] = SIM.falconListeners[ev] || []).push(fn);
      },
      off: function (ev, fn) {
        if (!SIM.falconListeners[ev]) return;
        SIM.falconListeners[ev] = SIM.falconListeners[ev].filter(function (f) { return f !== fn; });
      },
      trigger: function (ev, payload) {
        var list = SIM.falconListeners[ev];
        if (!list) return;
        list.slice().forEach(function (fn) {
          try { fn(payload); } catch (_) {}
        });
      },
      toast: function (opts) {
        var msg = typeof opts === "string" ? opts : (opts && opts.message) || "";
        emitSimEvent("toast", msg);
      },
      navTo: function (opts) { emitSimEvent("toast", "navTo -> " + ((opts && opts.url) || opts)); },
      redirectTo: function (opts) { emitSimEvent("toast", "redirectTo -> " + ((opts && opts.url) || opts)); },
      finish: function () { emitSimEvent("toast", "触发返回/退出 (finish)"); },
      closeApp: function () { emitSimEvent("toast", "触发关闭应用 (closeApp)"); },
    };

    try {
      await import(config.entryUrl);
      if (typeof g.$falcon.__loadModuleDefault === "function") {
        var PageComp = await g.$falcon.__loadModuleDefault(config.page || "index");
        await mountPageComponent(Vue, PageComp);
      }
    } catch (err) {
      pushError("boot", err && err.stack ? err.stack : String(err));
    }
  };

  async function mountPageComponent(Vue, PageComp) {
    SIM.currentPageComp = PageComp;
    var host = document.getElementById("of-viewport");
    if (!host || !PageComp) return;
    if (SIM.rootVm) {
      try { SIM.rootVm.$destroy(); } catch (_) {}
      SIM.rootVm = null;
    }
    host.innerHTML = '<div id="of-app-mount" style="width:100%;height:100%;display:flex;flex-direction:column;"></div>';
    var Ctor = Vue.extend(PageComp);
    var vm = new Ctor();
    vm.$mount("#of-app-mount");
    SIM.rootVm = vm;
    SIM.pageVm = vm;
    setTimeout(inspectDomInternal, 60);
  }

  g.__OF_SIM_INJECT_INTENT__ = function (payload) {
    var p = Object.assign({
      requestId: "sim-ext-" + Date.now(),
      callerAppId: "org.openpen.sim.files",
      targetAppId: SIM.appId,
      targetPage: "index",
      action: "view",
      uri: "storage://Documents/sample-novel.txt",
      uriScope: "storage",
      fileName: "sample-novel.txt",
      mimeType: "text/plain",
      title: "sample-novel.txt",
      extras: {},
      expectResult: false,
      writableGrant: false,
      timestampMs: Date.now(),
    }, payload || {});
    SIM.lastIntent = p;
    if (SIM.intentListeners.length > 0) {
      SIM.pendingIntent = null;
      SIM.intentListeners.slice().forEach(function (entry) {
        try { entry.fn(p); } catch (e) { pushError("onIntent", e && e.stack ? e.stack : String(e)); }
      });
    } else {
      SIM.pendingIntent = p;
    }
    emitSimEvent("toast", "注入 Intent: " + p.action + " · " + p.uri);
  };

  g.__OF_SIM_WRITE_PUBLIC_FILE__ = function (storageUri, uint8Arr) {
    fsMod.writeFileSync(storageUri, uint8Arr);
  };

  g.__OF_SIM_TRIGGER_SCAN__ = function (text) {
    var ev = { text: String(text || ""), source: "simulator" };
    SIM.scanListeners.forEach(function (fn) {
      try { fn(ev); } catch (e) { pushError("scanResult", e); }
    });
  };

  g.__OF_SIM_EVICT_TEST__ = async function () {
    if (!SIM.rootVm) return;
    var opts = SIM.rootVm.$options;
    if (typeof opts.onHide === "function") {
      try { opts.onHide.call(SIM.rootVm); } catch (_) {}
    }
    var CompDef = Object.assign({}, opts);
    delete CompDef._Ctor;
    await mountPageComponent(g.Vue, {
      name: opts.name,
      components: opts.components,
      props: opts.props,
      data: opts.data,
      computed: opts.computed,
      methods: opts.methods,
      mounted: opts.mounted,
      beforeDestroy: opts.beforeDestroy,
      onHide: opts.onHide,
      render: opts.render,
      staticRenderFns: opts.staticRenderFns,
      style: opts.style,
    });
    emitSimEvent("toast", "已模拟 128MB Lite 后台驱逐并重新挂载（验证 definePageState 恢复）");
  };

  g.__OF_SIM_SET_PRESET__ = function (preset) {
    SIM.preset = preset;
    if (g.$falcon && g.$falcon.env) {
      g.$falcon.env.platform = preset.platformId;
      g.$falcon.env.deviceModel = preset.deviceModel;
      g.$falcon.env.screenWidth = preset.width;
      g.$falcon.env.screenHeight = preset.height;
    }
    if (SIM.currentPageComp && g.Vue) {
      mountPageComponent(g.Vue, SIM.currentPageComp);
    }
  };
})(window);
