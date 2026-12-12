# Iteration 177 - 居中创作入口与桌面工作台

## Context

用户确认 Claude Code 与 Arena 风格并重的方案 B。首页采用居中创作输入框，收去此前的仿古图画、纸张和边角装饰，保留现有小说工作流。按用户要求直接组织多代理协作并手动维护记录。

## Plan

### Implementation Context
- `must_read`: `src/web/templates.py`, `src/web/icons.py`, `src/web/assets/studio.js`, `src/web/assets/wizard.js`, `src/web/assets/app.css`, `tests/test_web_writing_studio.py`
- `expected_changes`: `src/web/templates.py`, `src/web/icons.py`, `src/web/assets/studio.js`, `src/web/assets/library.js`, `src/web/assets/wizard.js`, `src/web/assets/app.css`, `src/web/assets/studio.css`, `src/web/assets/library.css`, `src/web/assets/writing.css`, `src/web/assets/journey.css`, `src/web/assets/continuation.js`, `src/web/assets/records.css`, `tests/test_web_ui_design_system.py`, `tests/test_web_writing_studio.py`, `README.md`, `docs/product/GETTING_STARTED.md`, `docs/AGENT_HANDOFF.md`
- `do_not_touch`: 真实模型、用户配置、用户作品、工作区内容、生成和计费策略、外部发布。

1. 共用居中立意及文件选择入口与创建向导，原地确认后才提交。保留最近作品、灵感和快速跳转。
2. 重绘品牌和书封，统一桌面导航、按钮、工作台、阅读与任务页面的排版及状态反馈。
3. 用隔离的合成书库验证，做聚焦测试、独立只读复核和修复，再提交与标准离线验收。

## Acceptance

### Review Context
- `correctness_behavior`: 验证首页模式切换、返回、文件、立意、重复提交保护、独立向导和快捷键行为一致。
- `security_boundary`: 草稿及文件不放入 URL 或持久存储，作品名与文件名安全渲染，确认前零写入，保留计费、来源校验及提交不明状态保护。
- `extra_risk_view`: 检查桌面层次、阅读及对照编辑可用性、控件溢出、键盘与强制颜色模式。

- A177-01 首页可输入原创立意或选取小说文件，返回保留内容。通过合成作品端到端验证。
- A177-02 桌面界面风格统一，书架、编辑、导航和任务操作保持可用。
- A177-03 聚焦检查和独立只读审查通过，确认的问题完成修复与回归。
- A177-04 在干净实现提交上通过一次标准离线验收。

## Implementation Notes

- 首页使用一块居中的输入区。原创、导入、拖放、灵感追加、最近作品和快捷键共用这一入口。普通回车换行，⌘/Ctrl + Enter 与箭头都进入作品名确认页。
- 首页和独立向导复用确认表单。切换视图时移动原控件，文件和立意留在本页。导航状态仅含固定的创作方式和返回标记。进入确认页才读运行方式，保留对另一份草稿、计费和提交状态不明的保护。
- 桌面界面采用暖白底、炭黑文字、陶橙标识和浅灰分段按钮。重画本地图标和按书名稳定映射的几何封面。正文与细纲可并排查看，专注模式保留排版及保存工具。
- 用户指定以多代理协作直接实施。三位代理分别提供入口、书架和编辑器代码方案，主线程集成并验证。另三位独立代理只读复核。

## Acceptance Result

- **A177-01 通过（`local-e2e`）**　通过首页文件选择器导入合成 TXT，确认后仅发送一次导入请求。切成 14 章，选到第 13 章，返回书架可见新增作品。原创路径从首页输入立意，关闭自动扩写，确认后一次请求创建，进入工作台，书架及最近作品均可见。两条流程在最终实现提交上重跑通过。
- **A177-02 通过（`local-e2e`）**　Chromium 覆盖 19 个页面状态 × 26 种窗口尺寸（宽 303 至 1920 像素），未发现页面横向溢出、可见按钮和按钮链接小于 44 × 44 像素、文字裁切、重复 ID 或表单字段缺少标签。另覆盖空书架、长书名、列表异常、菜单与分段按钮、专注翻页、并排编辑、键盘焦点、高对比度与减少动态效果。
- **A177-03 通过**　520 项聚焦测试、JS 和 Python 语法、harness、小说边界及差异空白检查通过。三方独立只读复核后重跑。检查中文输入法与快捷键、拖放、双向切换、旧链接、草稿保留、付费确认取消、尚在提交时后退、确认结果不明与成功后跳转中断。提交异常和价格状态通过浏览器拦截模拟。
- **A177-04 通过（`mock-functional`）**　在 `802f00d99fa2bf2cbb5ebdd4833f6ae271db27fd` 上执行一次 `bash scripts/verify.sh`。schema v3 / `canonical-novel-mock-offline`，2051 tests / 15 steps / 91 秒，run `cb4689a37fcf405e9387abd3b3417fd8`，`tracked_scope_clean=true`。收官提交仅含本文与交接文档。

### Knowledge Promotion
- `decision`: `none`
- `destination`: `none`
- `reason`: 本轮调整 Web 展现和现有创建入口，使用说明随实现更新。

## 文件变更汇总

- `src/web/{templates,icons}.py` 与 `src/web/assets/{studio,library,wizard,continuation}.js` 调整首页、共用确认流程、书封、图标与选章文案。
- `src/web/assets/{app,studio,library,journey,writing,records}.css` 更新全站排版、导航、控件、阅读编辑与任务展示。
- `tests/test_web_ui_design_system.py`、`tests/test_web_writing_studio.py` 更新界面契约和脚本行为回归。
- `README.md`、`docs/product/GETTING_STARTED.md`、迭代索引、本文与交接文档更新入口说明和验收证据。

## 不在本轮范围

真实模型请求、修改用户作品、变更上传和生成策略、推送或部署。

## Notes

- 正确性复核发现确认页快捷切换失效、带尾斜杠的向导不能打开指定方式、清空立意返回仍显示必填错误，以及创建成功后跳转中断可能困在忙碌表单。主线程复核并修复，在浏览器中验证切换、前进后退和拦截导航。
- 边界复核独立发现快捷切换和尾斜杠问题，建议单独禁用立意输入框自动填充，已落实。主线程核对文件名转义、未提交内容、仅在确认后写入、价格未知及提交结果不明时的保护。未发现新增对外请求或绕过确认的路径。
- 桌面复核发现强制颜色模式下选中和焦点标记重合、菜单文字断点与分段样式优先级问题。已修正，并根据是否有文件更新箭头提示、补足书架列表悬停反馈。主线程验证键盘焦点、菜单和书架列表。
- 浏览器检查限本地 Chromium 和合成作品。未在 Safari 或 Firefox 上实测文件拖放与历史恢复，未验证本轮真实模型调用。14 组桌面截图对照保留在本机，未提交。
