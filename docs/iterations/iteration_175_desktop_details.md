# Iteration 175 - 桌面写作界面装帧与控件细节

## Context

用户希望在上一版的基础上继续打磨框线、转角、间距与视觉质感。桌面优先，保留原有创作路径。沿用用户指定的协作方式，直接分配给多个实施子代理，手动维护本轮记录。

## Plan

### Implementation Context
- `must_read`: `src/web/templates.py`, `src/web/static.py`, `src/web/icons.py`, `src/web/assets/app.css`, `src/web/assets/studio.css`, `src/web/assets/records.css`, `tests/test_web_ui_design_system.py`, `tests/test_web_writing_studio.py`
- `expected_changes`: `src/web/icons.py`, `src/web/templates.py`, `src/web/assets/app.css`, `src/web/assets/studio.css`, `src/web/assets/library.css`, `src/web/assets/journey.css`, `src/web/assets/writing.css`, `src/web/assets/records.css`, `tests/test_web_writing_studio.py`, `docs/AGENT_HANDOFF.md`
- `do_not_touch`: 真实配置、用户作品与素材、后端接口、写作流程、收费逻辑和无关的历史记录。

1. 以首屏、书架和稿纸的现有桌面截图作基线。主线程负责扉页、导航、弹窗、表单、偏好与记录，三个实施子代理分别负责书架与概览、向导与书签、稿纸与工作台。
2. 在本地合成作品上检查各页实景，调整边框强弱、留白和图形尺度。复测常见桌面宽度、短窗口、键盘焦点与缩减动效。
3. 先做聚焦测试，完成独立只读审查，修复并回归后提交。在干净实现提交上做一次标准离线验收。

## Acceptance

### Review Context
- `correctness_behavior`: 原有入口、表单、阅读和编辑布局保持可用，检查滚动、点击区域、溢出与键盘焦点。
- `security_boundary`: 静态装饰不接收用户输入、不加载外部资源，不遮挡费用、状态、确认与取消操作。
- `extra_risk_view`: 对照桌面截图，检查长书名、短窗口、侧栏、稿纸、边角和弹层的视觉一致性。

- A175-01 统一桌面控件和纸页细节，保留插画、书封与交互。
- A175-02 使用合成书库做桌面实测，复查窄窗口和关键控件状态。
- A175-03 聚焦测试及独立审查完成，修复问题并复测。
- A175-04 在干净的实现提交上执行标准离线验证。

## Implementation Notes

- 首页以一枚本地矢量角花旋转拼成四角，细线连接框边。收紧插画和标题的留白，在灵感签上加纸边与邮票齿线。侧栏闲置处放山水小舟，展开书目或窗口较矮时给导航让出空间。所有新增图形都不参与点击和读屏顺序。
- 书架六款封面沿用原画，按尺寸绘制压痕和纸边。1440 像素宽容纳六本，长短书名混排时底部的章节数与创作阶段对齐。概览使用双线和目录引导线。
- 新建作品的两幅插图增加细框与菱形。导入区补键盘焦点，起点滑块呈书签状。阅读页用朱红书签和章末小印收尾，编辑页以折角批注呈现细纲，将保存状态移到操作旁。
- 调整按钮、下拉箭头、标签、任务时间线和偏好开关的颜色与线宽。快速跳转保留键盘选中标记，常见桌面高度下显示九个完整选项。表单短提示平衡换行。未改动 JavaScript、接口或生成路径。

### 只读审查与回归

- 正确性审查指出章节跳转和对比版本的样式覆盖了下拉箭头，侧栏滚动区会截断焦点框。主线程在浏览器复现后拆开背景和内边距声明，改用内侧焦点框。逐一核对六种下拉框的图标与右侧留白，高对比度模式保留原生控件。
- 边界审查指出全屏模糊会妨碍付费确认时核对书名。仅快速跳转保留模糊，实测确认提示、作品名和取消入口可见，取消后输入保留。没有发起模型请求。
- 桌面设计审查指出短屏侧栏底部不全、关闭态开关对比不足和细纲箭头靠近折角。收紧间距后，1280 × 720 可见完整导航和返回书架，保留 44 像素行高。加深轨道后与滑块的对比度约为 3.2 比 1，折角与箭头间留出空隙。
- 主线程用中英文长标题、四位数章数复核，修复分屏时列表小书封覆盖标题及状态的问题。两种书架布局均重新查验。未遗留已知阻断项。

## Acceptance Result

- **A175-01 通过**　保留原有入口、表单、导航、读写和确认行为。实查首页角花、封面压痕、创作向导、书签、稿纸、细纲、记录与设置，保留 14 组相同作品的前后版本截图供本地对照。
- **A175-02 通过（`local-e2e`）**　Playwright 在隔离的模拟服务上遍历 19 个页面状态与 20 种窗口尺寸，共 380 组，宽度 320 至 1920 像素。未发现页面横向溢出、按钮文案裁切、按钮目标小于 44 像素、重复 ID、缺少表单标签或脚本异常。另有 125 项浏览器断言覆盖长书名、空搜索、长文件名、快捷跳转、书签起止、未保存提示、确认与取消、短屏导航、强制颜色和缩减动效等。实测合成文件导入、专注翻页及退出。长书名测试用本地页面响应替身，未操作私人作品。
- **A175-03 通过**　三位子代理独立只读检查正确性、边界和桌面设计，主线程逐项复核并回归。516 项聚焦测试、Python 语法、文档门禁、小说边界及差异检查通过。
- **A175-04 通过（`mock-functional`）**　在 `3dc52fd76b5cb2b21906bfa6668a667f47c18f01` 上执行一次 `bash scripts/verify.sh`。schema v3 / `canonical-novel-mock-offline`，2047 tests / 15 steps / 92 秒，run `b8c1433b90a14ca78a4cf242fd1cd8da`，`tracked_scope_clean=true`。收官提交仅修改本文和交接文档。

### Knowledge Promotion
- `decision`: `none`
- `destination`: `none`
- `reason`: 界面细节调整，使用步骤与长期规则不变。

## 文件变更汇总

- `src/web/icons.py`、`src/web/templates.py` 增加首页边角和侧栏风景。
- `src/web/assets/{app,studio,library,journey,writing,records}.css` 更新共享控件和各页面样式。
- `tests/test_web_writing_studio.py` 核对模板中的装饰图形不进入辅助功能树或键盘顺序。
- `docs/iterations/README.md`、本文与 `docs/AGENT_HANDOFF.md` 维护本轮索引和验收状态。

## 不在本轮范围

交互改版、真实模型调用、更改用户数据、推送和发布。

## Notes

桌面截图均使用本地隔离的合成作品。本地对照页包含两版截图及分隔线控件，未添加到产品路由或仓库。本轮桌面浏览器核验使用 Chromium，未进行真机移动端或其他浏览器的逐像素对照。
