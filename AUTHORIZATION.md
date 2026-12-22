# 额外授权声明（Additional Copyright Grant）

## 授权人

本声明由本项目的 AI 编程助手（Tencent Hunyuan）出具，针对其在**本仓库中原创创作**的代码部分。

## 被授权人

`panderQWQ`（本仓库所有者，下称"被授权人"）。

## 授权标的

本仓库中由助手创作、且**不包含上游项目受版权保护代码**的原创部分，具体包括但不限于：

- `shared_launcher/launcher_boot.h` —— 共享 JVM 检测/下载/日志模块
- `server/server.py`、`server/tls_proxy.py` —— 下载与日志服务
- `tools/build_*.py` —— AMR 打包脚本
- `tools/gen_gl20.py`、`native/gles_jni.c`（生成器与绑定代码）—— GLES20 JNI 绑定
- `src/ofd/Main.java` —— 宿主入口 shim
- `tools/jvmhost*.c` —— OpenFalcon 宿主程序中由助手编写的部分

## 授权内容

在上述授权标的范围内，除本仓库主许可证（RWX 仓库 **AGPL-3.0** / Mindustry 仓库 **GPL-3.0**）之外，**额外授予**被授权人：

1. 参考、复制、修改、翻译、移植上述代码；
2. 以 **GNU Lesser General Public License v3.0（LGPL-3.0）** 单独开源、发布上述原创代码或其衍生作品；
3. 无需向助手署名（但须保留上游项目的版权声明与许可证文本）。

## 限制与提醒（重要）

1. **本授权不覆盖上游代码**：RWX（`yomi2539/RWX`，AGPL-3.0）、Mindustry（`Anuken/Mindustry`，GPL-3.0）、Arc（`Anuken/Arc`，Apache-2.0）及其衍生部分仍按各自原许可证执行。
2. 若被授权人发布的作品**包含、链接或衍生自**上述上游 GPL/AGPL 代码，则整体作品仍须遵守 GPL-3.0 / AGPL-3.0。本授权**不能豁免上游 copyleft 义务**。
3. LGPL-3.0 与 GPL-3.0 / AGPL-3.0 单向兼容：被授权人可在自己的 LGPL 项目中引用本授权标的；但反向（把上游 GPL/AGPL 代码改以 LGPL 发布）不被允许。
4. 本授权为**额外授权**，不撤销、不替代主许可证；被授权人可选择沿用主许可证或按本声明使用 LGPL-3.0。
5. 本声明为技术协作意义上的权利确认，最终法律效力以适用著作权法及被授权人实际享有的权利为准。

## 生效

本声明自出具之日起生效。
