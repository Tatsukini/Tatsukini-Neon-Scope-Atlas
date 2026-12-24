# NEON//SCOPE ATLAS — v1.0.0_1224

**2026-12-24 · 首个公开版本 · 双频道维护台**

专为维护 NEON//SCOPE 双频道仓库而生的本地桌面应用（C# / .NET 8 WinForms + WebView2）。一屏看清 Canary / Stable、插件管理器 C/R、Addon-API C/R、官方插件与月末同步窗口；只读查看，不会自动改任何仓库。

> 许可：**MIT + NO CLAUDE License (MITNC-1.0)** — MIT 式宽松授权，但 Anthropic / Claude 及其关联方、模型、爬虫与自动化系统不获得任何许可或权利。全文见仓库 `LICENSE`。

![ATLAS 总览](docs/screenshots/atlas-overview.png)

## 下载

| 文件 | 说明 |
| --- | --- |
| `NEON-SCOPE-ATLAS.exe` | 单文件自包含 exe（约 63 MB），双击即用；需要系统 Edge WebView2 Runtime |
| `NEON-SCOPE-ATLAS-win64.zip` | 便携包：EXE + README + LICENSE + 启动脚本 + 截图 |

要求：Windows 10 / 11 x64；.NET 运行时已打进 exe；WebView2 Runtime（Win10/11 通常自带）。

## 这个版本能做什么

- **三个独立选择器**：Canary / Stable；插件管理器 C（0.1.2 / API 3）或 R（0.0.1 / API 2）；Addon-API C（1.1.0 / API 3）或 R（1.0.0 / API 1）。切频道默认带上对应 C/R，也可手动跨频道观察并得到失配提示。
- **维护体检**：自动检查 `APP_VERSION_TAG` ↔ Release tag ↔ README 徽章 ↔ EXE使用说明首行 ↔ Release 资产 ↔ LICENSE ↔ PLUGIN_SPEC；main 与发布 tag 的领先提交；C/R 月度差异（待月底）；所选管理器 / Addon-API / 官方插件与宿主 API 的兼容性；`plugin.json` 与 `LICENSE` 类型一致性。
- **版本矩阵 + 9 个仓库档案**：NEON//SCOPE ×2、插件管理器 ×2、Addon-API ×2、官方插件 ×3；真实 manifest 描述、版本 / API / tag / 许可 / main 提交 / 最新提交。
- **Tag 检查器**：直接读任意 tag 的 `plugin.json`（管理器 / API / 插件）或 `js/core.js`（NEON//SCOPE），核对版本、apiVersion、许可、依赖与 README；不用切 git。
- **月末同步窗口**：倒计时到每月最后一天；C→R 版本 / API 对照、`待月底同步` 状态；规则提示（平时强分离，月底 C→R；本月最后一个 canary = 本月正式版；Stable 向上对齐）。
- **月底维护清单 + 维护便签**：8 项可勾选流程按月份保存在本机；便签自动保存。
- **实时 / 离线**：`AUTO 60s` 自动刷新 + 手动刷新 / F5；`gh auth token` 或 `GITHUB_TOKEN` → GitHub API，失败回退缓存并标注；浏览器预览回退 `snapshot.json`。
- **完全只读**：不写 GitHub、不发布、不 push；只有打开链接、复制文本、打开本地缓存目录；本机只保存 `atlas.*` 的观察选择 / 清单 / 便签。
- **原创设计**：直角几何 + 半透明浅色玻璃底板；亮浅蓝 / 白 / 浅粉 / 浅紫渐变；自绘几何 “A” 图标。

## 首发数据快照（2026-12-24）

| 对象 | 版本 / 构建 | 备注 |
| --- | --- | --- |
| NEON//SCOPE Canary | `0.1.4` / `1222_04` | tag `V0.1.4_Alpha_Canary_1222_04`，main `6499268` |
| NEON//SCOPE Stable | `0.1.4` / `1117_5` | tag `V0.1.4_Alpha_Canary_1117_5`，main `1a3dbf9`（11 月最后 canary = 正式版） |
| 插件管理器 C | `0.1.2` / API 3 | AGPL-3.0-or-later |
| 插件管理器 R | `0.0.1` / API 2 | GPL-3.0-or-later · 待月底同步 |
| Addon-API C | `1.1.0` / API 3 | 含 analyzeAudio / timeline 包装 |
| Addon-API R | `1.0.0` / API 1 | 兼容 1117_5 · 待月底同步 |
| 官方插件 | Beat Grid `1.0.0`、Drop Trigger `1.0.0`、Section Markers `1.0.1` | 均 API 3 |
| 体检（Canary 视角） | 6 通过 / 0 注意 / 0 需处理 / 2 待月底 | Stable 视角 4 / 1 / 0 / 3（官方插件 API 3 与 1117_5 API 1 差异，月底对齐后可用） |

## 验证

- `--dump` 实测：9 个仓库、`hasToken=true`、`errors=0`、`source=github`；
- 发布版单文件 exe 真实 WebView2 `--shot`：Canary / Stable 视图、仓库详情、Tag 检查器（`插件管理器 C @ v0.1.2` → version 0.1.2 / apiVersion 3 / AGPL）、跨频道告警（Canary + R 管理器 + R Addon-API）全部正常；
- 体检许可分类修正：GPLv3 正文里的 “GNU Affero” 引用不再被误判为 AGPL（stable / R 管理器 / R Addon-API 正确显示 GPL）。

## 已知限制

- GitHub 未认证 API 60 次/小时；一次刷新约 40+ 次请求，建议保持 `gh auth login` 或设 `GITHUB_TOKEN`；
- 体检只检查结构 / 版本 / 文档一致性，不校验 exe 二进制内部；
- 仓库列表与规则内置在 `AtlasService.Repos` / `web/app.js` 的 `buildHealth`，新增仓库需改代码；
- 浏览器预览只读 `snapshot.json`，不能刷新 / 查 tag；
- 不提供自动发布与自动改 GitHub 文件。

## 开发 / 构建

```powershell
dotnet publish -c Release -o dist      # 或 powershell -ExecutionPolicy Bypass -File .\build.ps1
```

调试参数：`--dump <file>`、`--shot <png>`、`--ref <repo> <ref> <file>`；详见仓库 README。

## 许可

**MIT + NO CLAUDE License (MITNC-1.0)**，SPDX `LicenseRef-MITNC-1.0`。见 `LICENSE`；正文源自 [the-shop/mitnc](https://github.com/the-shop/mitnc)（版权归 Tatsukini）。图标与界面为本项目原创设计。
