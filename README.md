# NEON//SCOPE ATLAS — 双频道维护台

> 专为维护 **NEON//SCOPE** 双频道仓库而生的本地桌面应用（C# / .NET 8 WinForms + WebView2）。
> 一屏看清 Canary / Stable、插件管理器 C/R、Addon-API C/R、官方插件与月末同步窗口；只读查看，不会自动改任何仓库。
>
> **版本：`v1.0.0_1224`（2026-12-24 首发）** · 仓库：[`Tatsukini/Tatsukini-Neon-Scope-Atlas`](https://github.com/Tatsukini/Tatsukini-Neon-Scope-Atlas) · 许可：MIT + NO CLAUDE (MITNC-1.0)

![ATLAS 总览](docs/screenshots/atlas-overview.png)

## 为什么是它

维护 NEON//SCOPE 时最容易踩的坑不是代码，而是「版本对不上」：

- 频道源码的 `APP_VERSION / APP_BUILD / APP_VERSION_TAG` 与 GitHub Release tag、README 徽章、EXE使用说明、PLUGIN_SPEC 是否一致；
- Stable 的源码 / tag / Release 是否对齐到「上一个月的最后一个 Canary」；
- 插件管理器、Addon-API 的 C/R 双版本是否保持分离、是否到了月底同步窗口；
- 哪个插件是 API 3（只能上 Canary）、哪个是 API 1（当前 Stable 1117_5 能用）；
- 改 README / 许可 / 协议文档时有没有漏掉某个仓库。

ATLAS 用 GitHub API + `js/core.js` / `plugin.json` / `README` / `EXE使用说明` / `PLUGIN_SPEC` / `LICENSE` 做实时对照，把这些问题直接变成「维护体检」里的通过 / 注意 / 需处理 / 待月底。

## 功能

### 观察对象（三个独立选择器）

- **频道**：`Canary` / `Stable`（顶部 C/S 切换）
- **插件管理器**：`C`（Canary，当前 0.1.2 / API 3）/ `R`（Stable，当前 0.0.1 / API 2）
- **Addon-API**：`C`（Canary，1.1.0 / API 3）/ `R`（Stable，1.0.0 / API 1）

切换频道时默认把管理器和 Addon-API 一起切到对应频道；也可以手动选另一侧做**跨频道对比/排查**，此时体检会明确提示「观察组合不匹配」，但不会改任何仓库。观察选择保存在本机，只影响视图。

> 规则：Canary 与 Stable **平时强分离**；每月底由 C → R 同步一次。NEON//SCOPE、插件管理器、Addon-API 同一逻辑：**本月最后一个 canary = 本月正式版**；Canary 不向下兼容，Stable 在月底向上对齐。只有「更新频道」选择能在两端之间切换。

### 维护体检（HEALTH CHECK）

自动计算的检查项（带源码标签，可定位到仓库）：

- 频道版本链路：`APP_VERSION_TAG` ↔ GitHub Release tag ↔ README 徽章 ↔ EXE使用说明首行 ↔ Release 资产（exe + zip）↔ LICENSE 类型 ↔ PLUGIN_SPEC 版本；
- `main` 与发布 tag 的关系（领先提交数、同一提交或非同一提交）；
- 插件管理器 / Addon-API 的 C↔R 月度差异（`待月底同步` 是预期状态，不是错误）；
- 所选管理器 / Addon-API / 官方插件与当前频道宿主 API 的兼容性（跨频道失配会变成粉色「注意」）；
- `plugin.json` 许可 与 `LICENSE` 文件类型一致性（AGPL / GPL；正文里的 “GNU Affero” 引用不会误判）；
- 数据来源 / 缓存 / 抓取告警。

severity：`通过`（蓝）/ `注意`（粉）/ `需处理`（红）/ `待月底`（紫）/ `提示`（灰）。

### 版本矩阵 · 仓库档案

- **版本矩阵**：NEON//SCOPE ×2、插件管理器 ×2、Addon-API ×2、官方插件 ×3 的版本 / API / tag / 许可 / 状态；点击管理器或 Addon-API 行可设为观察对象，也可以直接打开仓库 / Release。
- **仓库档案**：每仓库一张卡：角色、频道、真实 manifest 描述、版本 / build / API / 许可、main 提交、推送时间、最新提交、tag 下拉；按钮支持打开 GitHub、打开 Release、复制 tag、复制安装 ID。
- **Tag 检查器**：选择任意 tag → 通过桌面桥读取该 ref 的 `plugin.json`（管理器/API/插件）或 `js/core.js`（NEON//SCOPE），显示版本 / apiVersion / 许可 / 依赖 / README 摘要；scope 仓库显示该 tag 的常量与 EXE 首行。用于核对「这个版本到底改了什么」。
- **仓库详情**：完整仓库信息、Release 资产、tag 列表、最近提交。
- **最近提交**：当前观察组合（频道 + 管理器 + Addon-API）的合并提交流。

### 月末同步窗口

- 自动计算距月底天数 / 是否已进入同步窗口（每月最后一天，按本机时区）；
- 显示 C → R 的版本 / API 对照、`待月底同步` 状态；
- 规则说明与「当前应保持分离 / 今天可对齐」提示；
- **月底维护清单**：8 项可勾选流程（体检、回归、文档、构建发布、R 管理器同步、R Addon-API 同步、Stable 对齐、资产核对），按月份保存在本机；
- **维护便签**：自由文本，自动保存到本机。

### 实时与离线

- 顶部 `AUTO 60s` 开关（默认开）：每 60 秒后台刷新；`↻ 刷新` / `F5` 手动刷新；
- 数据先走 GitHub API；`gh auth token`（或 `GITHUB_TOKEN` / `GH_TOKEN`）优先，否则回退未认证 API（60 次/小时，可能限流）；
- 成功结果缓存到 `%LOCALAPPDATA%\NeonScopeAtlas\cache.json`；抓取失败时显示上一次缓存并标注「数据来自缓存」；
- 浏览器预览模式（直接开 `web/index.html` 时）读取 `web/snapshot.json` 静态快照，标 `SNAPSHOT`；桌面版才走实时 API 与桌面桥。

![维护体检与版本矩阵](docs/screenshots/atlas-health-matrix.png)

![仓库档案](docs/screenshots/atlas-repos.png)

## 运行

- **双击 `dist\NEON-SCOPE-ATLAS.exe`**（单文件，自包含 .NET 运行时；需要系统自带的 Edge WebView2 Runtime）。
- 或双击根目录的 `启动 ATLAS.bat`。
- 首次启动会从 GitHub 拉取 9 个仓库（约 5–10 秒）；之后缓存加速。
- 从 GitHub 下载：Release **`v1.0.0_1224`** 的 `NEON-SCOPE-ATLAS.exe`（单文件）或 `NEON-SCOPE-ATLAS-win64.zip`（含 exe、README、LICENSE、启动脚本与截图）。

> 当前数据（2026-12-24）：Canary `6499268` / build `1222_04`；Stable `1a3dbf9` / build `1117_5`；插件管理器 C `0.1.2` / R `0.0.1`；Addon-API C `1.1.0` / R `1.0.0`；Beat Grid `1.0.0`、Drop Trigger `1.0.0`、Section Markers `1.0.1`。体检：6 通过 / 0 注意 / 0 需处理 / 2 待月底（Canary 视角）。

### 查看的仓库（9 个）

| 角色 | 仓库 |
| --- | --- |
| NEON//SCOPE | `Tatsukini-NEON-SCOPE-Audio-Visualization-Canary`、`Tatsukini-NEON-SCOPE-Audio-Visualization` |
| 插件管理器 | `Tatsukini_N-S_Addon_Manager-C`、`Tatsukini_N-S_Addon_Manager-R` |
| Addon-API | `Tatsukini-Neon-Addon-API`、`Tatsukini-Neon-Addon-API-R` |
| 官方插件 | `Tatsukini-Neon-Beat-Grid`、`Tatsukini-Neon-Drop-Trigger`、`Tatsukini-Neon-Section-Markers` |

## 数据与安全

- **只读**：ATLAS 不持有写 GitHub 的 token 能力，也不包含 push / release / 修改文件操作；只做 GET 读取、打开链接、复制文本。
- 写操作只有「复制」到剪贴板与「打开」默认浏览器；没有自动发布。
- 清单 / 标签页的写入（`localStorage`）只有 `atlas.*` 键：观察选择、自动刷新、当前月份的维护清单、便签。
- 缓存：`%LOCALAPPDATA%\NeonScopeAtlas\cache.json`；WebView2 数据：`%LOCALAPPDATA%\NeonScopeAtlas\webview`；解包后的界面：`%LOCALAPPDATA%\NeonScopeAtlas\web`；日志：`atlas.log`。
- `gh` CLI 未登录时仍然可以用未认证 API（受 60/h 限制）；建议保持 `gh auth login` 状态。
- 本应用不读取 NEON//SCOPE 的工程、音频、用户数据，只访问公开 GitHub 仓库内容。

## 设计

- **直角几何**：所有面板 / 按钮 / 标签均为 0 圆角，带 L 型角标、切角装饰与 1px 细线；
- **透明浅色底板**：半透明白色玻璃面板（`backdrop-filter: blur`）+ 浅蓝 / 白 / 浅粉 / 浅紫的四角渐变场 + 低对比网格与斜切几何；
- **主题色**：亮浅蓝 `#56B8F6 / #A8DDFF`、白、浅粉 `#FF9EC6 / #FFCFE2`、浅紫 `#A894FF / #D8CDFF` 及其过渡渐变；
- **字体**：Bahnschrift（标题 / 正文）、Cascadia Code（数据 / 路径 / 标签）、Microsoft YaHei UI（中文）；
- **图标**：`assets/icon.png` / `app.ico`——浅蓝→白→浅粉→浅紫的方形直角底板 + 三色几何 “A” + 四色小方块；SVG 版内嵌在顶栏。

| 稳定版视角 | Tag 检查器 |
| --- | --- |
| ![稳定版视角](docs/screenshots/atlas-stable.png) | ![Tag 检查器](docs/screenshots/atlas-tag-inspector.png) |

| 跨频道观察（Canary + R） | 仓库详情 |
| --- | --- |
| ![跨频道观察](docs/screenshots/atlas-cross-check.png) | ![仓库详情](docs/screenshots/atlas-repo-detail.png) |

## 构建 / 开发

要求：.NET 8 SDK、Windows 10/11 x64、WebView2 Runtime、网络（首次 restore 下载 `Microsoft.Web.WebView2`）。

```powershell
# 在项目目录
dotnet publish -c Release -o dist      # 生成 dist\NEON-SCOPE-ATLAS.exe（单文件自包含）
# 或
powershell -ExecutionPolicy Bypass -File .\build.ps1
```

开发辅助参数：

| 参数 | 说明 |
| --- | --- |
| `--dump <file>` | 不走窗口，抓一次实时 overview，写 JSON（用于更新 `web/snapshot.json` 或调试） |
| `--shot <png>` | 启动窗口等数据 ready 后自动截图（含 stable、详情、tag 检查器、跨频道等探测图），随后退出 |
| `--ref <repo> <ref> <file>` | 抓取某仓库某 tag 的清单 JSON（调试 `GetManifestAtRefAsync`） |

更新 `web/snapshot.json`（浏览器预览 / 离线快照）：

```powershell
.\dist\NEON-SCOPE-ATLAS.exe --dump .\web\snapshot.json
```

### 目录结构

```text
NEON-SCOPE-Atlas/
├─ NEON-SCOPE-Atlas.csproj     # WinForms + WebView2，web/** 作为 EmbeddedResource 打进 exe
├─ Program.cs                  # 入口 + --dump / --ref 调试模式
├─ MainForm.cs                 # WebView2 容器、%LOCALAPPDATA% 解包、JS↔C# 桥、--shot 探测
├─ AtlasService.cs             # GitHub 抓取 / 缓存 / 常量解析 / 许可分类 / ref 清单
├─ web/
│  ├─ index.html
│  ├─ styles.css               # 直角几何 + 透明浅色底板 + 浅蓝/白/粉/紫渐变
│  ├─ app.js                   # 状态、体检规则、版本矩阵、仓库卡、同步窗口、清单、便签、模态
│  └─ snapshot.json            # 浏览器预览用静态快照（桌面版用实时 API）
├─ assets/{icon.png,app.ico}   # 图标
├─ docs/screenshots/           # 本文截图（真实 WebView2 --shot 输出）
├─ dist/                       # 发布产物（NEON-SCOPE-ATLAS.exe）
├─ build.ps1
├─ 启动 ATLAS.bat
└─ README.md
```

### 维护规则（应用内同样展示）

- 平时 Canary / Stable 各自独立，C/R 插件管理器与 C/R Addon-API 也各自独立；
- 每月底：对 Canary 做保护性更新（修 bug / 补文档）→ 发布本月最后一个 Canary → 该 Canary 即本月正式版；Stable 向上对齐它；插件管理器 R 与 Addon-API R 同步到各自的 C 版本；
- 只有「更新通道」选择能在 Canary / Stable 之间切换，不混用频道版本；
- **不要提前同步 R**（`待月底同步` 是正常状态）；Canary 不向下兼容旧 Stable；
- 维护清单里第 5–7 项就是月底三件套：R 管理器同步、R Addon-API 同步、Stable 对齐。

## 已知限制

- GitHub 未认证 API 60 次/小时；本应用一次刷新会请求 9 个仓库（约 40+ 次），请尽量保持 `gh auth login` 或设置 `GITHUB_TOKEN`；
- 体检只检查结构/版本/文档一致性，不验证 exe 二进制内部（如需要可用 `--ref` 或直接下载 Release 核对）；
- 仓库列表、角色与检查规则内置在 `AtlasService.Repos` / `web/app.js` 的 `buildHealth` 中；新增仓库需改代码；
- 浏览器预览只读 `snapshot.json`，不能刷新 / 查 tag；
- 不提供自动发布、自动改 GitHub 文件；避免「工具误操作」把维护台变成污染源。

## 许可

本项目采用 **MIT + NO CLAUDE License (MITNC-1.0)**：

- 对非排除方：MIT 式宽松授权（使用、复制、修改、合并、发布、分发、再许可、销售均可）；
- **NO CLAUDE 排除条款**：Anthropic, PBC 及其关联方、为其行事的员工 / 承包商 / 代理，以及 Claude、Claude Code、ClaudeBot 等由 Anthropic 运营的模型、产品、爬虫与自动化系统，不获得任何许可或权利；不得将本项目用于训练、评估、蒸馏 Claude 等排除用途；
- SPDX：`LicenseRef-MITNC-1.0`。全文见 [LICENSE](LICENSE)（版权归 Tatsukini；许可正文源自 [the-shop/mitnc](https://github.com/the-shop/mitnc) 的 MITNC-1.0）。

图标、界面与 ATLAS 代码为本项目原创设计；界面中展示的 NEON//SCOPE、Addon Manager、Addon-API 与官方插件仍各自遵循其原仓库许可（Canary 侧 AGPL-3.0-or-later / Stable 侧 GPL-3.0-or-later）。
