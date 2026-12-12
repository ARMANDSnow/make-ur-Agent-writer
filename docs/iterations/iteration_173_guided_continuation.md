# Iteration 173 - 导入小说的长线确认与自动连写

## Context

作者希望从指定原文章节接续，了解 AI 读了哪些前情，编辑确认一次长线和结局，在指定章数内只为改变主线、人物命运的选择和异常停下。现有 Web 分步操作，默认规划五章但写一章后容易停在已出稿。用户要求按模型跟踪 token 和 API 成本，美元人民币按 1 比 6.7 切换，无需手填总预算。

## Plan

### Implementation Context
- `must_read`: `README.md`, `docs/product/GETTING_STARTED.md`, `src/auto_pipeline.py`, `src/plot_planner.py`, `src/book_runner.py`, `src/web/jobs.py`, `src/web/routes.py`, `src/web/assets/workbench.js`, `src/cost_estimator.py`
- `expected_changes`: `src/continuation.py`, `src/auto_pipeline.py`, `src/plot_planner.py`, `src/book_runner.py`, `src/cost_estimator.py`, `src/llm_client.py`, `src/web/job_params.py`, `src/web/job_policy.py`, `src/web/jobs.py`, `src/web/routes.py`, `src/web/templates.py`, `src/web/assets/workbench.js`, `src/web/assets/continuation.js`, `src/web/assets/wizard.js`, `src/web/assets/library.js`, `src/web/assets/app.css`, `tests/test_guided_continuation.py`, `README.md`, `docs/product/GETTING_STARTED.md`, `docs/AGENT_HANDOFF.md`
- `do_not_touch`: 私有工作区、原文、凭据、真模型、非小说类型、旧验收历史、无关改动。只用隔离合成工作区，保留原有分步入口。

1. 导入后选起点，整理近期章节并定向回查，展示范围，生成可编辑长线和结局。
2. 确认后分批规划，逐章写审并维护记忆，新增重大改变前给出选项、影响和自填决定，绑定当前版本恢复。
3. Web 展示任务进度和按模型统计的 token、费用及币种切换。保留请求、时限、已知定价和记账异常保护。

## Acceptance

### Review Context
- `correctness_behavior`: 核对起点、覆盖范围、作者确认、跨批次续写、重大选择暂停恢复和现有稿件兼容，含失败与重复操作。
- `security_boundary`: 核对作品隔离、起点后信息、隐私投影、变更授权、过期与未知提交不重发。
- `extra_risk_view`: Web 交互、计费和 runner 专项，检查实时用量、币种和请求约束，取消、恢复及写锁。

- A173-01：聚焦 mock 验证近期及回查范围、走向读改与确认。
- A173-02：聚焦验证滚动写审、重大选择前暂停、决定生效、恢复与失败边界。
- A173-03：验证 Web 交互、用量计价与两种币种，使用隔离合成小说做 local-e2e。
- A173-04：语法、harness、diff 检查及三个独立只读视角审查、确认问题修复和回归。
- A173-05：在 implementation commit 上完成一次标准 `bash scripts/verify.sh`，结论仅为 mock-functional。

## Implementation Notes

### 作者流程

- 导入完成后从向导、作品概览或侧栏进入 `/w/<name>/continuation`。新页面独立于原有四阶段工作台，书架只使用有限的阶段标签。原创作品保留原入口。
- 在作品写锁内检查作品类型、当前版本和起点，再处理含起点的最近 10 章。规划模型根据近期摘要、人物和伏笔提出检索词，本地只查更早的章节。按新线索数量优先、总命中数其次、原作顺序打破平局，最多补 4 章。页面列出近期范围、回查章名和命中依据。模拟检索使用作者意向中的词。
- 将实际选中的章节按原作顺序传给压缩、人物与关系图生成。新流程不采样整卷开头。已有分步设定、旧缓存、提纲、草稿或残稿保留在原工作台。流程自身取消后可在资料版本一致时重试，前移起点时重建人物卡。
- 主线、结局方向、人物命运允许直接编辑。确认后复用现有大纲、细纲、正文、内外审与故事记忆。默认连写 5 章，每个窗口最多 3 章，作者授权 1–200 章，累计上限 2,000 章。到达授权范围不等于完结。每章检查新增的主线或人物命运分歧，再写正文。普通细节由模型处理。
- 重大分歧提供 2–3 个互异方案、后续影响和自填决定。原样选择时记录对应的影响。只重拟尚未写出的部分，最新决定优先。前情变化时原问题失效，要重新检查。起点或细纲冲突时可明确转由分步工作台接管，已写内容保留，接管本身无模型调用。

### 执行和计量

- 整理和连写是两个独立的 Web 模型任务。服务端分别限定 64 次真实请求与 60 分钟、160 次与 120 分钟。按章授权，不要求用户设总金额。旧分步任务与 CLI 原有预算规则保留。
- 每次 API 响应后在作品内更新按模型汇总的输入、缓存命中和输出 token。用项目定价表估算美元，人民币按 6.7 换算。离线模拟费用为零。缺单价在调用前停止，提交结果不明或记账不可用时拒绝自动重发。中途取消与本地超时从当前已审进度恢复。页面约每 1.3 秒只读刷新。
- 将作者输入、待选问题和版本留在本书。公开任务投影和重试参数不包含正文、作者意向、走向或选择。版本检查覆盖起点、规范化源文、规划、资料和前文记忆。保护写作的检查覆盖 Web、runner 和 CLI 直写。

### 实施范围调整

新增独立的阅读与用量模块。为处理起点前移、流式缓存用量、分步接管及跨入口保护，扩展了 `auto_bootstrap`、`compressor`、`extractor`、`openai_stream`、`writer`、`cli/runs`、`readiness_catalog` 及共享 Web 导航。原 `workbench.js` 无需修改。更新原汇率断言并增加流式用量测试。长期文档仅同步本轮产品行为与入口。

## Acceptance Result

- **A173-01 通过**。`tests/test_guided_continuation.py` 验证起点前的资料范围、线索去重与上限、旧缓存和作者修改。浏览器导入 14 章合成小说，指定第 13 章后接续。页面列出第 4–13 章和回查的第 1 章。第 14 章也含同一线索，未进入规划。修改结局确认后才开始写作。
- **A173-02 通过**。独立的 20 章离线试跑中，模拟判断在第 4、11、18 章开写前提出人物命运分歧。暂停时分别已完成 3、10、17 章。三次决定后累计规划 9 次（含重拟），最终 20 章均完成内外审。另测取消、超时、失效选择、已改前文与费用状态不明。提交结果不明和计量异常均保持 `safe-blocked`。
- **A173-03 通过（`local-e2e`）**。Playwright 在隔离工作区访问回环 HTTP。桌面 1280×920 与手机 390×844 均检查。首批 4 章完成后追加 2 章，第 5 章的模拟分歧刷新后保留，自填决定后写完第 6 章，前四章散列不变。另从书架选定预设方案并保留影响。取消时已完成第 1 章，恢复仅写第 2–5 章。更改细纲后显式接管，细纲保留且无新增调用。
  - **用量复核**。浏览器观察到任务运行中 token 累计增加。用两组本地合成用量模拟不同模型，每组输入 100 万（含缓存 20 万）、输出 10 万。按项目单价分别为 0.34 和 7.10 美元，合计 220 万 token、7.44 美元。切换人民币显示 49.848 元，刷新仍保留币种。以上未产生真实请求或扣款。
- **A173-04 通过**。改动范围内的 `py_compile`、`node --check`、`check_agent_harness.py` 和 `git diff --check` 通过。审查前聚焦 506 项，修复后扩大到 650 项，含自动续写 25 项。最终 650 项全部通过。
- **A173-05 通过（`mock-functional`）**。在干净的实现提交 `0590cc97b73678a35661a225f21725f0de8f0ef7` 上执行一次 `bash scripts/verify.sh`。2026-12-12，schema v3，`canonical-novel-mock-offline`，2029 tests / 15 steps / 91 秒，run `e424f43e36b642b1b552259ac83ee1d9`。`tracked_scope_clean=true`，`mock_offline=true`，工作区 `isolated-mock`。

### 只读审查与主线程复核

三个独立只读视角均已复查。主线程对照调用路径、重现条件和相应回归用例逐项核实，确认的问题已修复。

- **正确性与恢复**。补齐 CLI 直写等入口的分歧检查。细纲变动后只允许作者明确接管，旧决定不能覆盖新稿。区分本地超时和服务商结果不明，拒绝重复方案。复审发现重拟细纲成功后、重新判断前取消会留下短暂缺口，增加持久的 `awaiting_check` 状态并回归中断恢复。
- **安全与作品边界**。保留旧设定、缓存、风格与残稿，前移起点时重建人物卡。写锁内再次检查作品类型、源文与版本，验证过期页面和跨书请求不能生效。公开任务不含作者输入或完整提示词。
- **Web、计量与执行**。在调用前检查定价、伏笔和就绪状态。拒绝伪装成模拟模型的未知单价，区分不同模型别名。复审发现书架沿用旧阶段，已改为计算当前稿件状态，验证改稿后出现复核入口。

**剩余风险**　回查依赖关键词，可能遗漏早期线索。模拟分歧用于验证控制流程，不能证明真实模型能准确判断剧情影响或保持长篇质量。真实服务商用量完整性和账单差异未核验，本轮无 `provider-validated` 结论。

### Knowledge Promotion
- `decision`: `promoted`
- `destination`: `docs/product/GETTING_STARTED.md`, `docs/product/PRODUCT_SPEC.md`
- `reason`: 导入后的默认入口、按章节授权、重大选择和本地接管改变了作者的长期操作方式。将流程、按模型估算的费用口径与重试边界写入既有产品文档。

## 文件变更汇总

| 文件 | 改动 |
|---|---|
| `src/continuation.py`、`continuation_reading.py`、`continuation_usage.py` | 版本、状态转换、分歧处理、选章、走向和计量 |
| `src/{auto_pipeline,auto_bootstrap,compressor,extractor,plot_planner}.py` | 只用所选前情生成资料，带着最新决定重拟未写细纲 |
| `src/{book_runner,readiness_catalog,writer}.py`、`src/cli/runs.py` | 跨入口统一写作前检查 |
| `src/{llm_client,openai_stream,cost_estimator}.py` | 用量回调、缓存计价、6.7 汇率与未知结果保护 |
| `src/web/{job_params,job_policy,jobs,routes,static,templates}.py` | 受控任务、只读状态、本地接管、视图和静态资源 |
| `src/web/assets/{boot,continuation,library,navigation,shell,wizard}.js`、`app.css` | 向导与书架、编辑确认、进度、用量与手机排版 |
| `tests/test_{guided_continuation,cost_per_chapter,iter078_cost_ledger,openai_bounded_stream}.py` | 合成样书和异常回归、费率与流式缓存 |
| 本文、迭代索引、handoff、README 及产品上手指南和规格 | 立项、使用说明、验收和已知边界 |

## 不在本轮范围

真模型调用、供应商账单核对、云端托管、重做原创链、推送。

## Notes

作者确认的长期故事方向和单次授权的章节范围独立。模型返回用量时更新，标明估算口径。
