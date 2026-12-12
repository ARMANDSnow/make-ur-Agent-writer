# Iteration 174 - 小说创作工作台与阅读界面重构

## Context

用户要求先将已有本地提交推送并合并，再直接由多个子代理协作改造完整 Web UI。本轮不调用两个迭代技能。此前的 5 个提交已通过 [PR #4](https://github.com/ARMANDSnow/make-ur-Agent-writer/pull/4) 合并。新工作从合并提交 `b7dbc99` 开始，独立留在本地分支。

实施中用户补充桌面优先，授权调整凭据暂停规则，并在验收后使用指定本地小说和低价 OpenAI 模型做一次研究样本续写。真实测试只由主线程执行，不进入标准验收。

## Plan

### Implementation Context
- `must_read`: `docs/product/GETTING_STARTED.md`, `src/web/templates.py`, `src/web/static.py`, `src/web/assets/app.css`, `src/web/assets/shell.js`, `src/web/assets/navigation.js`, `src/web/assets/boot.js`, `tests/test_web_ui_design_system.py`, `tests/test_web_public_phase_c.py`
- `expected_changes`: `AGENTS.md`, `README.md`, `src/web/icons.py`, `src/web/assets/records.css`, `tests/test_iter167_novel_only_split.py`, `tests/test_web_phase_d.py`, `tests/test_workbench_e2e.py`, `src/web/templates.py`, `src/web/static.py`, `src/web/routes.py`, `src/web/jobs.py`, `tests/test_web_iter157_health_closure.py`, `src/web/assets/app.css`, `src/web/assets/crane.webp`, `src/web/assets/studio.js`, `src/web/assets/studio.css`, `src/web/assets/shell.js`, `src/web/assets/boot.js`, `src/web/assets/navigation.js`, `src/web/assets/library.js`, `src/web/assets/library.css`, `src/web/assets/wizard.js`, `src/web/assets/continuation.js`, `src/web/assets/journey.css`, `src/web/assets/chapters.js`, `src/web/assets/workbench.js`, `src/web/assets/plan.js`, `src/web/assets/writing.css`, `src/web/assets/activity.js`, `src/web/assets/settings.js`, `src/web/assets/trash.js`, `tests/test_web_ui_design_system.py`, `tests/test_web_routes_get.py`, `tests/test_web_writing_studio.py`, `docs/product/GETTING_STARTED.md`, `docs/AGENT_HANDOFF.md`
- `do_not_touch`: 不改动用户原文、私有工作区、现有环境配置、计费和生成流程、非小说内容以及无关历史。

1. 主线程建立统一排版、图形、导航、首页和辅助页，三个实施子代理分别负责书架与作品概览、导入与自动续写、工作台与章节编辑。
2. 让作者从最近作品直接返回创作，用键盘切换页面，独立调整阅读与编辑体验。所有操作复用原有路由与守卫。
3. 使用本地合成作品进行桌面、平板、手机交互回归，完成独立只读审查并收官。

## Acceptance

### Review Context
- `correctness_behavior`: 核对创建、导入、章节和走向、任务状态、存稿、切换与失败恢复，尤其是未保存编辑。
- `security_boundary`: 核对动态内容转义、仅小说作品、公开投影、费用与破坏性操作确认、静态资源边界、离线运行。
- `extra_risk_view`: 复核跨页面响应式、键盘与读屏、混合语言长标题、弹窗和专注阅读，触控目标保持可操作。

- A174-01：所有公共和小说页面应用新界面，首屏与书架提供真实入口、空白和失败状态。
- A174-02：用合成作品在桌面和手机视口操作导入、自动续写、工作台、章节与辅助页，核对键盘和离开守卫。
- A174-03：静态与聚焦测试通过，完成多视角独立审查并对修复做聚焦回归。
- A174-04：在干净的实现提交上执行标准离线验收，仅判定 mock-functional。

## Implementation Notes

- 分三组实施书架与作品概览、向导与自动续写、工作台与章节。主线程接入本地插画、导航、设置、回收站、任务与检查，并复核整合。保持一个本地 CSS 和一个主脚本，无构建步骤、运行时外部字体或远程组件。
- 首页仅用内置代号预填立意。最近三部作品复用书架阶段说明，快速跳转复用当前作品可见导航和离开守卫。以六幅本地矢量小画生成封面，隐藏书名之外的书稿内容。
- 书签按全书目录顺序选择起点，预告最近十章和最多四章的回查范围。编辑器宽屏并排显示细纲，专注模式随翻页延续。章末只检查相邻正式稿文件名，复用小说类型守卫与无跟随目录读取，不扫描全书正文。
- 浏览器联调发现保存短稿后详情继续显示旧评审字数，现按当前文稿 Unicode 码点计数。历史评审和本次复核分列。任务刷新保留筛选，状态未知时保留核对入口。设置提交中新增的修改不会被较早响应擦除。
- 接到用户授权后将凭据规则限定到该次指定用途，不移除意外发现时的停止要求。不将授权材料加入全量测试或仓库。
- 审查中发现概览缺少未知提交的标记，列表刷新后看不到已请求取消。为此在 `jobs.py` 的公开投影中提供有限的核对原因和正在取消的布尔状态，不向概览传递任务参数或失败详情。在章节页检查读取前后的作品身份。扩展原有轮询测试，错配任务编号时停止刷新并保留核对入口。

### 只读审查与回归

- **正确性**　向导内切换使用原页面，提交前提示另一份未保存的输入。工作台只更新请求期间未继续编辑的字段，保留失败和取消前的编辑。保存、发起复核和刷新正文分别处理。主线程在浏览器模拟延迟、冲突、断线、终态读取失败，核对请求次数及保留的文字。复核发现刷新任务会错误跳回首页，现已复测刷新仍在当前作品。
- **安全与作品边界**　按服务端确认的字段更新设置，提交不明时不建议重试或换名新建。只有当前终态任务经过作者核对，才可重读状态并恢复后续操作，重读本身不创建任务。测试同名作品替换、符号链接、未知提交、掩码跳过和保存时再次编辑。独立复核未发现剩余阻塞问题。
- **桌面交互**　跨书切换在最终离开时才放弃修改。保存或请求取消中禁止关闭弹窗。修复折叠阶段定位、章节目录入口、跨页样式和轮询引起的焦点丢失。主线程用键盘逐项验证。浏览器测试使用隔离的合成作品，没有读屏器或真实触屏设备验收。

## Acceptance Result

进行中。

### Knowledge Promotion
- `decision`: <待定>
- `destination`: <待定>
- `reason`: <待定>

## 文件变更汇总

实施后按最终变更记录。

## 不在本轮范围

向 GitHub 发布本轮新界面、改变模型路由或收费标准、整书上传、长篇质量结论和保存用户凭据。

## Notes

交互参考 [Radix 的单选切换](https://www.radix-ui.com/primitives/docs/components/toggle-group)、[shadcn 的命令面板](https://ui.shadcn.com/docs/components/command)、[iA Writer 的专注写作](https://ia.net/writer) 和 [Scrivener 的文稿组织](https://www.literatureandlatte.com/scrivener/overview)。组件使用原生 HTML、CSS 和 JavaScript。
