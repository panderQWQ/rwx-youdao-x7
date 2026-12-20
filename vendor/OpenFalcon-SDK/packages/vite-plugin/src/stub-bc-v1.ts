// SPDX-License-Identifier: MIT

/**
 * Encodes a self-contained ES5 script into a genuine QuickJS 2020-07-05 (`BC_VERSION = 1`,
 * `CONFIG_BIGNUM` tag layout) ES module `.js.bin` binary.
 *
 * This allows stock Youdao `libfalcon.so` (on R3 32-bit uClibc, P5, X3S, X7 Pro, etc.) to
 * deserialize and execute the root `app.js.bin` / `index.js.bin` fallback stub directly without
 * requiring a legacy C `qjsc` binary on the developer's machine.
 */
export function encodeQuickJsV1EvalModule(moduleName: string, scriptSource: string): Buffer {
  const asciiPayload = escapeToAsciiJs(scriptSource);
  const out: number[] = [];

  const pushU8 = (v: number) => out.push(v & 0xff);
  const pushU16LE = (v: number) => {
    out.push(v & 0xff, (v >>> 8) & 0xff);
  };
  const pushU32LE = (v: number) => {
    out.push(v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff);
  };
  const pushLeb128 = (val: number) => {
    let v = val >>> 0;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
  };
  const pushAsciiString = (s: string) => {
    const bytes = Buffer.from(s, "ascii");
    // JS_WriteString: (len << 1) | is_wide_char(0)
    pushLeb128((bytes.length << 1) | 0);
    for (const b of bytes) out.push(b);
  };
  const pushAtomIdx = (atomTableIdx: number) => {
    // bc_put_atom: (idx << 1) | 0
    pushLeb128((atomTableIdx << 1) | 0);
  };

  // 1. Header: BC_VERSION = 1 (QuickJS 2020-07-05)
  pushU8(1);

  // 2. Atom table: 2 custom atoms starting at BC_V1_FIRST_ATOM = 209
  pushLeb128(2);
  pushAsciiString(moduleName); // atom idx 209
  pushAsciiString("<eval>");   // atom idx 210

  // 3. Root object: BC_TAG_MODULE in v1 (13 + 2 = 15 due to CONFIG_BIGNUM tags)
  pushU8(15);
  pushAtomIdx(209); // module_name
  pushLeb128(0);    // req_module_entries_count
  pushLeb128(0);    // export_entries_count
  pushLeb128(0);    // star_export_entries_count
  pushLeb128(0);    // import_entries_count
  // Note: BC_VERSION=1 has no `has_tla` byte

  // 4. Module body function: BC_TAG_FUNCTION_BYTECODE in v1 (12 + 2 = 14)
  pushU8(14);
  // flags: has_simple_parameter_list (1 << 1) | arguments_allowed (1 << 9) = 0x0202, func_kind = JS_FUNC_NORMAL (0), has_debug = 0
  pushU16LE(0x0202);
  pushU8(1); // js_mode = JS_MODE_STRICT
  pushAtomIdx(210); // func_name = "<eval>"
  pushLeb128(0); // arg_count
  pushLeb128(0); // var_count
  pushLeb128(0); // defined_arg_count
  pushLeb128(4); // stack_size
  pushLeb128(0); // closure_var_count
  pushLeb128(1); // cpool_count = 1 (the script string)

  // Bytecode (10 bytes): eval(cpool[0]); return undefined;
  // v1 opcodes from quickjs_v1_compat.h:
  //   56  = OP_get_var (followed by raw u32 atom index: 58 = JS_ATOM_eval in v1)
  //   190 = OP_push_const8 (followed by u8 cpool index 0)
  //   238 = OP_call1
  //   14  = OP_drop
  //   41  = OP_return_undef
  const bc = [56, 58, 0, 0, 0, 190, 0, 238, 14, 41];
  pushLeb128(bc.length); // byte_code_len
  pushLeb128(0);         // local_count
  for (const b of bc) pushU8(b);

  // 5. Constant pool [0]: BC_TAG_STRING (7)
  pushU8(7);
  pushAsciiString(asciiPayload);

  return Buffer.from(out);
}

function escapeToAsciiJs(str: string): string {
  let out = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      out += str[i];
    } else if (code === 0x0a) {
      out += "\n";
    } else if (code === 0x09) {
      out += " ";
    } else if (code === 0x0d) {
      // skip CR
    } else {
      out += "\\u" + code.toString(16).padStart(4, "0");
    }
  }
  return out;
}

/**
 * Generates the minimal standalone stock fallback script (`<= 152px` tall so it fits
 * every dictionary pen from R3 `640x172` through P5 `960x280`) showing ONLY:
 *   "请先安装 OpenFalcon" + "返回桌面" button.
 */
export function buildStockFallbackAppScript(appName: string): string {
  const safeAppName = JSON.stringify(appName || "此应用");
  return `(function(g){
  var isOldOf = !!(g.__of_boot_app || g.__openfalcon__);
  var title = isOldOf ? "请更新 OpenFalcon" : "请先安装 OpenFalcon";
  var detail = isOldOf
    ? (${safeAppName} + " 需要更新版本的 OpenFalcon 运行环境")
    : (${safeAppName} + " 基于 OpenFalcon SDK 构建，无法在原厂环境运行");

  var GuardPage = {
    name: "OpenFalconGuard",
    style: {
      root: {
        width: "100vw",
        height: "100vh",
        backgroundColor: "#000000",
        justifyContent: "center",
        alignItems: "center",
        paddingLeft: "20px",
        paddingRight: "20px"
      },
      card: {
        backgroundColor: "#141418",
        borderWidth: "1px",
        borderColor: "#383842",
        borderRadius: "14px",
        paddingTop: "12px",
        paddingBottom: "12px",
        paddingLeft: "22px",
        paddingRight: "22px",
        alignItems: "center",
        maxWidth: "560px"
      },
      title: {
        fontSize: "19px",
        fontWeight: "bold",
        color: "#ff9f0a",
        textAlign: "center",
        lines: 1
      },
      sub: {
        fontSize: "13px",
        color: "#d1d1d6",
        textAlign: "center",
        lines: 2,
        marginTop: "6px"
      },
      btn: {
        marginTop: "10px",
        paddingTop: "6px",
        paddingBottom: "6px",
        paddingLeft: "22px",
        paddingRight: "22px",
        borderRadius: "14px",
        backgroundColor: "#2c2c34",
        borderWidth: "1px",
        borderColor: "#52525e",
        alignItems: "center",
        justifyContent: "center"
      },
      btnTxt: {
        fontSize: "14px",
        fontWeight: "bold",
        color: "#f5f5f7",
        textAlign: "center"
      }
    },
    methods: {
      exitToHome: function() {
        try {
          if (g.$falcon && typeof g.$falcon.finish === "function") g.$falcon.finish();
        } catch (_) {}
      }
    },
    render: function(h) {
      var self = this;
      var S = self.$options.style;
      return h("div", { staticClass: ["root"], style: S.root }, [
        h("div", { staticClass: ["card"], style: S.card }, [
          h("text", { staticClass: ["title"], style: S.title }, [title]),
          h("text", { staticClass: ["sub"], style: S.sub }, [detail]),
          h("div", { staticClass: ["btn"], style: S.btn, on: { click: function() { self.exitToHome(); } } }, [
            h("text", { staticClass: ["btnTxt"], style: S.btnTxt }, ["返回桌面"])
          ])
        ])
      ]);
    }
  };

  var BaseApp = (g.$falcon && g.$falcon.App) ? g.$falcon.App : (class {});
  class StubApp extends BaseApp {}
  StubApp.meta = {
    name: ${safeAppName},
    version: "1.0.0",
    isSingleJsBundle: true,
    pages: {
      index: "index"
    }
  };
  if (g.$falcon) {
    g.$falcon.__AppClazz = StubApp;
    g.$falcon.__loadModuleDefault = function() {
      return Promise.resolve(GuardPage);
    };
  }
  g.__of_guard_page_def__ = GuardPage;
})(typeof globalThis !== "undefined" ? globalThis : window);`;
}

export function buildStockFallbackIndexScript(): string {
  return `(function(g){
  if (g.__of_guard_page_def__ && g.$falcon) {
    g.$falcon.__loadModuleDefault = function() {
      return Promise.resolve(g.__of_guard_page_def__);
    };
  }
})(typeof globalThis !== "undefined" ? globalThis : window);`;
}
