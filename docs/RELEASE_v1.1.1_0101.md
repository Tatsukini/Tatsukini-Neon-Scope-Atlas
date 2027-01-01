## ATLAS v1.1.1_0101

适配 NEON//SCOPE 0.2.0 双频道发布。

- 识别 Canary 和旧 Alpha_Canary 名称，解析两个频道的动态更新源。
- Stable 0.2.0 起按宿主 API 3、AGPL-3.0-or-later 检查，保留旧版本规则。
- C/R 的 API 一致但组件版本不同会显示为提示。选错频道仍会报警。
- 刷新 18 个仓库的预览快照。修复 ZIP 解压后启动脚本找不到同目录 EXE 的问题。

实测 Windows WebView2 中 Canary/C 和 Stable/R 两组各 5 项通过、3 项提示、0 项警告、0 项错误。实时结果随仓库状态变化。

Windows x64 需要 WebView2。可单独下载 EXE，或解压 ZIP 后运行。覆盖升级前请退出旧版 ATLAS。
