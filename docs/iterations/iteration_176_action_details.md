# Iteration 176 - 创作按钮与书页工具

## Context

用户希望细致改善桌面工作台中大面积纯色矩形按钮的观感。沿用此前指定的多代理方式，保留各操作、文字与调用边界，本轮手动维护记录。

## Plan

### Implementation Context
- `must_read`: `src/web/assets/app.css`, `src/web/assets/studio.css`, `src/web/templates.py`, `src/web/static.py`, `tests/test_web_ui_design_system.py`, `tests/test_web_writing_studio.py`
- `expected_changes`: `src/web/assets/app.css`, `src/web/assets/studio.css`, `src/web/assets/library.css`, `src/web/assets/writing.css`, `src/web/assets/journey.css`, `src/web/assets/records.css`, `src/web/icons.py`, `src/web/templates.py`, `tests/test_web_ui_design_system.py`, `docs/AGENT_HANDOFF.md`
- `do_not_touch`: 真实模型、用户配置与作品、生成和计费逻辑、接口及无关文件。

1. 主线程处理普通、次要、计费、危险和导航操作，保留原有语义与键盘行为。三位实施子代理分管首页动作、筛选切换和阅读创作工具。
2. 在隔离的模拟书库里对照各页面，核对静止、悬停、按下、聚焦、禁用、等待、确认与取消状态。
3. 聚焦检查后安排独立只读复核，修复后回归。提交实现并在干净提交上执行标准离线验证。

## Acceptance

### Review Context
- `correctness_behavior`: 选择器作用域、按钮点击范围、长标签、焦点、锁定和忙碌态。
- `security_boundary`: 计费和破坏性操作保持可辨识，原有确认及取消不变，图形只用静态本地资源。
- `extra_risk_view`: 检查桌面截图、图标与轮廓一致性、窄窗口及辅助显示模式。

- A176-01 按钮按作用呈现不同轮廓和材质，保持原入口与操作。
- A176-02 在隔离书库实测按钮和键盘状态，检查主要页面的布局。
- A176-03 通过聚焦测试，完成独立复核、修复和回归。
- A176-04 在干净的实现提交上执行标准离线验证。

## Implementation Notes

- 首页两枚题签分别配打开的书和毛笔，双层金线、侧边花纹只绘制在伪元素上，保留完整的链接、键盘焦点和指针区域。不支持遮罩和使用系统高对比度时回退到普通按钮。次要入口用燕尾签。
- 常用操作分为朱砂云纹、浅色纸面、方孔钱和警示三角四种外观。任务、检查、章节和搜索列表的跳转链接改为文字与圆箭头。顶栏和书架共用加号圆印，顶栏降低底色强度。
- 书架切换、任务与章节筛选由原有 `aria-pressed` 驱动圆印、刻线和菱形标记。续写起点的书签随所选章变化。阅读工具显示五档字号、专注印记和圆形翻页箭头。等待状态只保留一个转圈标记，保留禁用、键盘焦点和减少动态效果的适配。
- 三位子代理分别实施扉页、书架与筛选、阅读与写作控件，主线程统筹共用样式、图标、按钮层次与交互回归。沿用所有页面脚本、链接、表单行为和确认逻辑。

## Acceptance Result

待验收。

### Knowledge Promotion
- `decision`: `none`
- `destination`: `none`
- `reason`: 本轮聚焦控件呈现，没有改动使用步骤与工程边界。

## 文件变更汇总

- `src/web/assets/{app,studio,library,journey,writing,records}.css` 调整共享控件与各页面的视觉细节。
- `src/web/icons.py`、`src/web/templates.py` 新增并引用两枚首页线描图标。
- `tests/test_web_ui_design_system.py` 检查题签遮罩和内嵌 SVG 的格式、尺寸及外部引用。
- `docs/iterations/README.md`、本文与 `docs/AGENT_HANDOFF.md` 维护本轮索引、记录和验收摘要。

## 不在本轮范围

重做工作流、请求真实模型、修改用户作品、推送与发布。

## Notes

- 三位独立只读子代理复核行为正确性、凭据与操作边界、桌面视觉。主线程复现首页标志与文字链接的一角不可点击，改回小圆角。窄屏「重新开始」带图标后换行，收窄两侧留白后高度从 59 恢复至 44 像素。另将顶栏「新建作品」改为浅底并保留朱印。
- 安全审查未发现新增请求或确认绕过。收紧测试，单独断言首页按钮实际使用内嵌 SVG 遮罩，避免无关图标满足检查。
- 界面检查限本地 Chromium 和合成作品。未覆盖其他浏览器的遮罩渲染差异，本轮未触发真实计费。
