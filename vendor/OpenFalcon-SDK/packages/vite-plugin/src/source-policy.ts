// SPDX-License-Identifier: MIT
import * as fs from "node:fs";
import * as readline from "node:readline/promises";
import type { AppManifest } from "@openfalcon/types";

export type OpenSourceDecisionSource =
  | "dev"
  | "option"
  | "env"
  | "manifest"
  | "prompt"
  | "non-tty-default";

export interface OpenSourcePolicyResolution {
  openSource: boolean;
  source: OpenSourceDecisionSource;
}

export function parseEnvOpenSource(raw?: string): boolean | undefined {
  if (!raw) return undefined;
  const v = raw.trim().toLowerCase();
  if (v === "1" || v === "true" || v === "yes" || v === "y") return true;
  if (v === "0" || v === "false" || v === "no" || v === "n") return false;
  return undefined;
}

export function isInteractiveTty(): boolean {
  return Boolean(process.stdin.isTTY && process.stdout.isTTY) && !process.env.CI;
}

/**
 * Prompts the developer once at project creation or first production build whether
 * they wish to keep readable JS source in the `.amr` package.
 */
export async function promptOpenSourcePreference(projectLabel?: string): Promise<boolean> {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const label = projectLabel ? `「${projectLabel}」` : "当前应用";
    console.log("");
    console.log(`\x1b[36m[OpenFalcon 源码打包选项]\x1b[0m 正在配置 ${label} 的发布方式：`);
    console.log("  • 公开源码 (y)：.amr 内保留可读的 JS 代码，这非常有利于包括 OpenFalcon 团队在内的其他开发者帮助调试和排查应用问题。");
    console.log("  • 隐藏源码 (N)：构建期进行压缩混淆 + QuickJS 字节码预编译 (.js.bin, 剥离调试信息与源码)，并移除 .js 源码文件。");
    const answer = await rl.question("是否愿意在打包产物中公开 JS 源码？[y/N] (默认 N，仅询问一次，结果将写入 manifest.json): ");
    const norm = answer.trim().toLowerCase();
    return norm === "y" || norm === "yes" || norm === "是";
  } finally {
    rl.close();
  }
}

export function persistOpenSourceToManifest(manifestPath: string, openSource: boolean): void {
  const raw = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as AppManifest;
  const next: AppManifest = {
    ...raw,
    openfalcon: {
      ...(raw.openfalcon ?? {}),
      openSource,
    },
  };
  fs.writeFileSync(manifestPath, JSON.stringify(next, null, 2) + "\n");
}

export async function resolveBuildOpenSourcePolicy(params: {
  manifestPath: string;
  explicitOption?: boolean;
  isDevOrWatch?: boolean;
}): Promise<OpenSourcePolicyResolution> {
  if (params.isDevOrWatch) {
    return { openSource: true, source: "dev" };
  }
  if (typeof params.explicitOption === "boolean") {
    return { openSource: params.explicitOption, source: "option" };
  }

  const envChoice = parseEnvOpenSource(process.env.OPENFALCON_OPEN_SOURCE);
  if (envChoice !== undefined) {
    return { openSource: envChoice, source: "env" };
  }

  if (fs.existsSync(params.manifestPath)) {
    const raw = JSON.parse(fs.readFileSync(params.manifestPath, "utf8")) as AppManifest;
    if (typeof raw.openfalcon?.openSource === "boolean") {
      return { openSource: raw.openfalcon.openSource, source: "manifest" };
    }

    if (isInteractiveTty()) {
      const openSource = await promptOpenSourcePreference(raw.appName || raw.appid);
      persistOpenSourceToManifest(params.manifestPath, openSource);
      console.log(
        `\x1b[32m[openfalcon]\x1b[0m 已将 openfalcon.openSource = ${openSource} 写入 ${params.manifestPath}（后续构建不再重复询问）\n`
      );
      return { openSource, source: "prompt" };
    }
  }

  console.warn(
    "\x1b[33m[openfalcon]\x1b[0m 非交互环境且 manifest.json 未配置 openfalcon.openSource，默认执行构建期 .js.bin 预编译并剥离源码（可运行 `falcon init` 或设置 OPENFALCON_OPEN_SOURCE=1/0）。"
  );
  return { openSource: false, source: "non-tty-default" };
}
