# 环境搭建 (Windows / macOS / Linux)

OpenFalcon SDK 将所有编译与打包工具收敛为纯 **Node.js + WebAssembly** 工具链，外部开发者**无需安装 Linux 虚拟机、Docker、Python 或任何 ARM 交叉编译器**，即可在 Windows 10/11、macOS 或 Linux 上完成编码、条形屏热重载预览、`.amr` 打包校验与真机部署。

## 前置依赖

| 依赖 | 最低要求 | 说明 |
|---|---|---|
| **Node.js** | `>= 20.0.0` (推荐 20 LTS 或 22+) | 提供 ESM、内置 `zlib`/Test Runner 与 WebAssembly 支持 |
| **包管理器** | `npm` / `pnpm` / `yarn` 均可 | `pnpm` 或 `npm` 均可正常安装依赖并运行 `falcon` CLI |
| **Android ADB** *(真机调试需要)* | `platform-tools` (`adb` / `adb.exe`) | 无设备离线开发可暂不安装；Windows 下载 Google `platform-tools` 加入 `PATH` 即可 |

> [!TIP]
> 在 Windows 上开发时，**请务必开启或使用浏览器模拟器 `falcon dev --web`**（Windows 下若无原生 Linux Wayland 宿主机二进制，`falcon dev` 也会自动选择 `--web`）。无需管理员权限即可运行（CLI 已自动使用 NTFS Junction 处理目录链接）。

## 一、获取与初始化 SDK

在正式发布到公共 npm registry 之前，外部开发者可直接克隆官方仓库并通过 `pnpm` 在本地工作区使用：

```bash
git clone https://github.com/POSC-PMC/OpenFalcon-SDK.git
cd OpenFalcon-SDK

# 安装依赖并构建所有 SDK 包（@openfalcon/types, sdk, ui, vite-plugin, cli）
pnpm install
pnpm build
```

执行自检命令确认本机环境健康：

```bash
node packages/cli/bin/falcon.js doctor
```

期望输出应包含：
- `[OK] Node.js`
- `[OK] QuickJS BC_VERSION=5 WASM compiler`（验证 WASM 字节码编译器可用）
- `[OK] @resvg/resvg-js SVG->PNG renderer`（验证 Material Symbols 图标转换器在当前平台正常加载）
- `[OK] ADB CLI`（如已安装 ADB 并连接 P5/X3S 等设备，会同时打印设备当前 Slot 与 `apiLevel`）

## 二、词典笔端准备（可选，上机测试时操作）

1. 按设备侧说明通过 **FalconHub** 在词典笔上安装并激活 OpenFalcon 运行时（推荐 `v0.3.0 / API Level 2` 及以上槽位）。
2. 用 USB-C 数据线将词典笔接入电脑并打开 ADB：
   ```bash
   npx falcon doctor
   ```
3. 如果连接多台设备，通过 `--serial <serial>` 或环境变量 `ANDROID_SERIAL` 指定目标设备：
   ```bash
   # Windows PowerShell
   $env:ANDROID_SERIAL="2D11000004118617"
   npx falcon run
   ```
4. 若某设备 `adb shell` 提示 `login with 'adb shell auth' to continue`，请先在终端手工完成设备端认证后再执行 `falcon run` 或 `falcon logs`。
