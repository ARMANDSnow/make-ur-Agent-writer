# Iteration 171 - 小说 SOP、命令与创作工作台重构

## Context

以 iter170 的九阶段流程和既有命令、作品、审核记录为基线。用户要求重构整个项目、测试核心功能并完善前端。

## Plan

### Implementation Context

- `must_read`: `README.md`, `main.py`, `src/auto_pipeline.py`, `src/plot_planner.py`, `src/writer.py`, `src/reviewer.py`, `src/web/jobs.py`, `src/web/routes.py`, `src/web/static.py`, `src/web/templates.py`
- `expected_changes`: `main.py`, `src/auto_pipeline.py`, `src/chapter_status.py`, `src/plot_planner.py`, `src/writer.py`, `src/reviewer.py`, `src/web/jobs.py`, `src/web/routes.py`, `src/web/static.py`, `src/web/templates.py`
- `do_not_touch`: 用户原文、私有作品与运行记录、凭据以及短剧分支。

1. 素材准备与全流程共用可取消的阶段进度与预算检查。将 CLI 的命令注册和执行按业务域组织。
2. 集中章节计划、滚动窗口与审核规则，维持历史文件、继续写作及恢复契约。
3. 拆分 Web 请求参数和执行策略，使 HTTP 与后台任务共用作品模式守门。
4. 分离实际发布的样式和脚本，改善作品入口、工作台及编辑器的视觉层级与操作体验。

## Acceptance

### Review Context

- `correctness_behavior`: 既有 CLI 参数、工作区隔离、九阶段顺序、滚动章节和内外审结果。
- `security_boundary`: 付费前校验、预算守门、真实模型隔离、失败时无任务及无私有内容泄露。
- `extra_risk_view`: Web 响应式、导航交互、资源加载与现有编辑器合同。

- A171-01：聚焦测试覆盖素材、规划、审核、滚动与命令的新旧入口。
- A171-02：HTTP 与任务层共用同一模式策略，缺起点、非法参数和预算保持阻断。
- A171-03：在临时合成作品上实际浏览桌面及移动端主要页面并验证操作。
- A171-04：独立正确性、安全边界和 Web 审查闭环后，在实现提交运行一次标准验收，记录 mock-functional 结果。

## Implementation Notes

- 47 个 CLI 子命令按素材、写作、运行、诊断、作品管理注册。公共入口负责参数解析与工作区守门，具体服务按命令加载。
- 导入准备与全流程复用 normalize/split；子进度支持取消，组合任务校验与计费检查在调用模型前生效。章节顺序、计划指纹、滚动追加、审核判定与拒稿恢复从入口移至共享模块。
- HTTP 请求与后台任务共用创作模式和运行额度。书架与工作台共用正文计数，部分稿不计作正式稿。前端发行资源拆为 CSS/JS，通过原 URL 提供。
- 独立审查后补修默认工作区加载时序、付费前的全流程参数/起点校验、旧清单的路径与顺序、HTTP 公开字段、错误文本和跳过导航链接的键盘顺序。
- 范围补充包括素材检索、跨章摘要、生产 runner、CLI 子包语法检查、静态资产目录和针对性测试；它们均直接服务上述 SOP 和 Web 入口。

## Acceptance Result

- A171-01 通过。对照旧版 argparse 的 47 个顶层命令、嵌套命令和参数合同；素材、章节、审核、生产 runner 和 CLI 的聚焦测试通过。临时合成原创新书与三章导入作品经 HTTP 完成准备、辩论、两章细纲和第一章写盘；默认 mock 拒稿后两者均为 `retry_required`。
- A171-02 通过。模式、额度、起点、严格整数、错误输入、上下文、清单路径及缓存并发均有聚焦回归。公开章节清单只含展示字段，非法 tier 错误使用固定文案。
- A171-03 通过（`local-e2e`）。实际浏览器验证书架过滤/清除、进入四阶段工作台、章节编辑实时计数、Ctrl+S 保存和刷新回读、窄屏打开侧栏和 Escape 焦点恢复。13 个页面在 360、768、1440 像素检查无整页横向溢出。
- A171-04 通过。correctness、security/boundary 与独立 Web/UX 审查分别覆盖命令与工作区顺序、付费前守门/缓存输入、资源布局及键盘操作。有效问题已复核、修复并做聚焦回归。在 `ddaa2b4c401701989e89e3cb5256e6a86b5195e7` 上执行 `bash scripts/verify.sh`，schema v3 / `canonical-novel-mock-offline`，2035 tests / 15 steps / 82 秒，run `4bda65863b3b4aa1a5a4655509540cd2`，tracked scope clean，等级 `mock-functional`。
- 当前实现的真实模型质量、费用、10–20 章稳定性待验证。两个独立提取进程在同一章均未发布缓存时仍可能各调用一次；本轮覆盖的是已发布缓存复用。

### Knowledge Promotion

- `decision`: `promoted`
- `destination`: `docs/PROJECT_HISTORY.md`
- `reason`: 记录命令的工作区解析顺序、共享工作流策略与旧清单读取边界，供后续添加命令或阶段时复用。

## 文件变更汇总

| 文件 | 改动 |
|---|---|
| main.py、src/cli/、scripts/verify.sh | 命令注册、执行和离线验证 |
| src/auto_pipeline.py、pipeline_progress、extractor、chapter_manifest 等 | 素材、进度、旧清单兼容及预算 |
| chapter_plan、plot_planner、writer、reviewer、book_runner 等 | 章节计划、评审与恢复 |
| src/web/、src/web/assets/ | 任务策略、数据投影与前端 |
| tests/ | 入口、持久化、素材边界与界面回归 |
| README、handoff、history、iteration/index | 架构、当前状态和验收证据 |

## 不在本轮范围

真实模型、历史短剧数据、线上部署与推送。

## Notes

既有真实三章记录的版本与本轮离线验收分别记录。
