// SPDX-License-Identifier: MIT
import { createRequire } from "node:module";
import * as ts from "typescript";

const requireCjs = createRequire(import.meta.url);
const vueCompiler = requireCjs("vue-template-compiler/build") as {
  parseComponent(source: string, opts?: any): {
    template?: { content: string } | null;
    script?: { content: string; lang?: string } | null;
    styles?: Array<{ content: string }>;
  };
  compile(template: string): {
    render: string;
    staticRenderFns: string[];
    errors?: string[];
    tips?: string[];
  };
};

const SUPPORTED_STRIP_STYLE_KEYS = new Set([
  "display",
  "position",
  "flexDirection",
  "flexWrap",
  "flex",
  "flexGrow",
  "flexShrink",
  "flexBasis",
  "justifyContent",
  "alignItems",
  "alignSelf",
  "width",
  "height",
  "minWidth",
  "minHeight",
  "maxWidth",
  "maxHeight",
  "left",
  "top",
  "right",
  "bottom",
  "padding",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "paddingHorizontal",
  "paddingVertical",
  "margin",
  "marginTop",
  "marginRight",
  "marginBottom",
  "marginLeft",
  "marginHorizontal",
  "marginVertical",
  "gap",
  "rowGap",
  "columnGap",
  "border",
  "borderWidth",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "borderColor",
  "borderTopColor",
  "borderBottomColor",
  "borderRadius",
  "borderTopLeftRadius",
  "borderTopRightRadius",
  "background",
  "backgroundColor",
  "backgroundImage",
  "color",
  "opacity",
  "zIndex",
  "pointerEvents",
  "overflow",
  "overflowX",
  "overflowY",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "textDecoration",
  "textOverflow",
  "textAlign",
  "lines",
  "maxLines",
  "webkitLineClamp",
  "lineHeight",
  "letterSpacing",
  "transform",
]);

function kebabToCamel(prop: string): string {
  return prop.trim().replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

export interface CompiledSfcResult {
  code: string;
  warnings: string[];
}

export function parseStripCssToStyleMap(
  css: string,
  filename: string
): { styleMap: Record<string, Record<string, string>>; warnings: string[] } {
  const warnings: string[] = [];
  const styleMap: Record<string, Record<string, string>> = {};
  const cleaned = css.replace(/\/\*[\s\S]*?\*\//g, "");

  const ruleRegex = /([^{}]+)\{([^{}]*)\}/g;
  let match: RegExpExecArray | null;
  while ((match = ruleRegex.exec(cleaned)) !== null) {
    const rawSelectors = match[1].split(",").map((s) => s.trim()).filter(Boolean);
    const body = match[2];

    const props: Record<string, string> = {};
    for (const decl of body.split(";")) {
      const trimmed = decl.trim();
      if (!trimmed) continue;
      const colon = trimmed.indexOf(":");
      if (colon <= 0) continue;
      const rawKey = trimmed.slice(0, colon).trim();
      const rawVal = trimmed.slice(colon + 1).trim();
      const camelKey = kebabToCamel(rawKey);
      if (!SUPPORTED_STRIP_STYLE_KEYS.has(camelKey)) {
        warnings.push(
          `[openfalcon:css] ${filename}: unsupported Strip-UI CSS property '${rawKey}' (only nvue Flexbox & spx/px properties are rendered)`
        );
        continue;
      }
      if (camelKey === "display" && rawVal !== "flex" && rawVal !== "none") {
        warnings.push(
          `[openfalcon:css] ${filename}: unsupported 'display: ${rawVal}' (OpenFalcon containers always use Flexbox; use 'flex' or 'none')`
        );
        continue;
      }
      props[camelKey] = rawVal;
    }

    for (const sel of rawSelectors) {
      if (!sel.startsWith(".") || /[\s>+~:\[]/.test(sel.slice(1))) {
        warnings.push(
          `[openfalcon:css] ${filename}: complex selector '${sel}' ignored (use single class selectors like '.card' for O(1) C++ style caching)`
        );
        continue;
      }
      const className = sel.slice(1);
      styleMap[className] = { ...(styleMap[className] ?? {}), ...props };
    }
  }

  return { styleMap, warnings };
}

export function compileOpenFalconSfc(source: string, filename: string): CompiledSfcResult {
  const parsed = vueCompiler.parseComponent(source);
  const warnings: string[] = [];

  // 1. Compile <script> / <script lang="ts">
  let scriptCode = "const __of_sfc__ = {};";
  if (parsed.script?.content) {
    let rawScript = parsed.script.content;
    if (parsed.script.lang === "ts" || filename.endsWith(".ts.vue")) {
      const transpiled = ts.transpileModule(rawScript, {
        fileName: filename + ".ts",
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.ESNext,
          verbatimModuleSyntax: false,
        },
      });
      rawScript = transpiled.outputText;
    }
    scriptCode = rawScript.replace(/\bexport\s+default\b/, "const __of_sfc__ =");
  }

  // 2. Compile <template> via vue-template-compiler (wrapped with `new Function` so sloppy-mode `with(this)` works inside strict ES modules)
  let renderSetupCode = "";
  if (parsed.template?.content) {
    const compiled = vueCompiler.compile(parsed.template.content);
    if (compiled.errors?.length) {
      throw new Error(
        `[openfalcon:sfc] Template compile error in ${filename}:\n${compiled.errors.join("\n")}`
      );
    }
    const staticFns = (compiled.staticRenderFns || []).map((fnBody) => JSON.stringify(fnBody));
    renderSetupCode = `
__of_sfc__.render = new Function(${JSON.stringify(compiled.render)});
__of_sfc__.staticRenderFns = [${staticFns.map((s) => `new Function(${s})`).join(", ")}];
`;
  }

  // 3. Compile <style> blocks into OpenFalcon static `style` map
  const mergedStyles: Record<string, Record<string, string>> = {};
  for (const st of parsed.styles ?? []) {
    const { styleMap, warnings: w } = parseStripCssToStyleMap(st.content, filename);
    warnings.push(...w);
    for (const [cls, rules] of Object.entries(styleMap)) {
      mergedStyles[cls] = { ...(mergedStyles[cls] ?? {}), ...rules };
    }
  }

  const styleInjectCode =
    Object.keys(mergedStyles).length > 0
      ? `\n__of_sfc__.style = Object.assign({}, ${JSON.stringify(mergedStyles)}, __of_sfc__.style || {});\n`
      : "";

  return {
    code: `${scriptCode}\n${renderSetupCode}${styleInjectCode}\nexport default __of_sfc__;\n`,
    warnings,
  };
}
