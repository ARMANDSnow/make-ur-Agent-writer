# Agent Handoff

> 当前状态单一真源。阶段历史见 [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md)，逐轮证据见 [`iterations/`](iterations/README.md)。

## Current Snapshot

| 项目 | 当前事实 |
|---|---|
| 更新时间 | iter 172 / 2026-12-03 |
| Accepted implementation commit | `57c7f40520858c7a07dbc5647b7ab1e81f5783f2` |
| 日期 / accepted iteration | 2026-12-03 / iter172 |
| Active iteration | none（iter172 已收官） |
| 产品主线 | 小说原创与导入续写，本地 Web 和独立 MCP 均保留 |
| implementation | `57c7f40`（退役短剧入口与 Aeloon 专用插件） |
| 标准验收 | schema v3、`canonical-novel-mock-offline`、`mock-functional`，1999 tests / 15 steps / 85 秒。run `d7d30d64415d4cd7aa76b3fcad26af80`，tracked scope clean |
| 工作区 | 仅接受小说，缺少元数据文件的历史小说继续按原规则处理，显式非小说和无效元数据隔离 |
| GitHub | 清理前已推送并核对 `078e82e`。收官提交按用户要求快进更新 main，最终 SHA 见推送回执。 |
| 本轮范围 | 移除残余 UI、专用插件及其启动和维护工具，保留历史分支和旧作品。真实模型最近一次证据为 iter170。 |

## Capability Map

| 领域 | 已有能力 | 当前边界 |
|---|---|---|
| 小说数据链 | normalize、split、extract、compress、五类 proposal、起点安全知识视图 | 原文和衍生运行数据保持 gitignored；不修改 `小说txt/` |
| 小说创作 | debate、chapter plan、writer、5+1 review、lint/rewrite、rolling/advance | 真实3章和恢复通过；长篇质量与 SLA 未证明 |
| 创作模式 | `workspace.json` schema v2 权威 `creation_mode`；原创/续写同源投影 | legacy 只读推断；损坏/未知 metadata fail closed |
| 失败恢复 | 动态步骤安全中文、strict-approved 完成态、exact `retry_exhausted` / 完整软性 `external_review_reject` 受控恢复、当前稿审核后的 lint 失败归档与记忆恢复 | lost/unknown/submission-unknown 和一般失败不自动重提 |
| 长跑 | write-book、drive-book、supervisor、heartbeat/watchdog、预算、写锁、按全书进度补计划、逐章伏笔门禁 | 真实3章通过；10–20章 capstone 尚未执行 |
| Web | 四阶段工作台、编辑、任务恢复、搜索、版本与创作数据；响应式 Phase A-E、保存版本快照、单步取消 | 本地个人研究工具，不是公网多租户产品 |
| 安全边界 | mutation policy/intent、typed metadata-only provider failure、bounded no-follow JSONL、逐章 strict freshness、冻结计费 scope | 遥测/定价不可用时 fail closed；`submission_unknown` 无自动出边 |
| 通用集成 | 独立 MCP 提供八项小说工具，复用 HTTP 客户端及 Bearer 认证 | 工具分发到本机 HTTP 已实测，真实宿主联调需单独验证 |

## Latest Accepted Evidence

- iter172 工程验收使用 schema v3 / `canonical-novel-mock-offline`，implementation `57c7f40`，1999 tests / 15 steps / 85 秒，`mock-functional`，`tracked_scope_clean=true`，run `d7d30d64415d4cd7aa76b3fcad26af80`。
- 在临时合成工作区通过真正的本机 HTTP 检查首页、书架、向导和两条 404，并通过 MCP 工具分发器调用八项工具中的书目列表。详细记录见 [iter172](iterations/iteration_172_retire_modules.md)。
- iter171 已在本机验证原创与续写的准备、规划、正文写盘，以及书架搜索、编辑保存、侧栏和三种窗口宽度。

- 真实模型最近一次证据仍是 iter170 的有界三章与恢复（`5882a33`）。原始范围、外审凭证、成本估算和零新增调用的复验记录见 [iter170](iterations/iteration_170_novel_end_to_end_reliability.md)。10–20 章、质量稳定性及服务级 SLA 仍待验证。

## Retained Working Memory

### 1. 权威状态与小说模式

- workspace 选择必须先验证名称、根目录 identity、metadata 状态与 supported type；元数据损坏或声明了不支持的类型时拒绝访问。
- 小说来源由 `workspace.json` 的 `creation_mode` 决定。原创没有起点是正常状态；导入续写没有起点仍是续写，不得反推模式。
- overview、workbench、readiness、runner 和任务创建必须消费同一服务端投影，不能各自猜测阶段。

### 2. 安全与隐私

- 不主动读取 `.env`、`小说txt/`、私有 workspace、`data/`、`outputs/` 或 `logs/`。公开错误和 job 投影不含完整 prompt、签名 URL、凭据或 provider raw。
- 程序默认保留用户代理；只有显式 `DRAGON_RAJA_PROXY_MODE=sandbox-63501` 才适配本地隧道，失败仍保留原代理。
- mock 必须在 LiteLLM 首次导入前固定本地 cost map 并跳过代理探测；unittest discovery 触发真实调用是严重回归。
- 所有真实模型入口逐次授权。标准 `verify.sh` 只能证明 `mock-functional`。
- 真实模型必须有明确本地定价才能在请求前预留最坏费用；日志/计费 sink 降级后阻断下一次付费请求和 settlement。

### 3. 写作、评审与恢复

- Prompt 约束不能替代本地 schema、normalization 和 fail-closed fallback。空 ballot、缺字段、近似 JSON、布尔冒充整数、NaN/Infinity 和截断都必须在本地边界处理。
- 手改正文先失效当前章及后续章记忆；按章重新审核后用当前正文摘录恢复记忆，旧实体推进保留为失效历史。审核通过但记忆更新失败仍不可完成。
- 滚动规划按全书进度补齐下一窗口并保留远期计划；伏笔人工确认绑定当前正文/计划/审核，证据过期即恢复门禁。
- 写作完成态要求 durable 草稿、当前计划及明确外审完成凭证一致；同hash的内审报告不能证明外审完成。Reject、halt、重试耗尽或未知状态必须保留为可处理状态。
- 完整失败稿仅在阶段、hash与上下文匹配后复用，仍须完整审核。明确外审软拒稿与重试耗尽通过显式单章归档重生成恢复，不自动放行。
- 付费失败恢复必须绑定同章同原因 durable terminal、上游 freshness、状态指纹、claim 和当前 job ownership；不能把普通 force 当成恢复。

### 4. Web 与并发边界

- 保存只确认实际提交的字段值及 DOM 身份；保存过程中新增输入仍 dirty，异步详情刷新必须拒绝过期成功与失败。
- dirty 与 active job 是有序但不同的导航守门：同 workspace 先解决未保存内容，离开/切书才处理 active job。
- hydration、任务或 metadata 未知时 mutation 保持禁用；lost/404/坏状态停止轮询且零重提。
- 文件身份检查必须覆盖实际 mutation 窗口。回收站 destructive 操作使用锁、nofollow parent fd、inode 二次匹配和 dir-fd 操作，避免检查后对象被替换。
- 日志和 preflight 只能通过共享 bounded reader 读取：dir-fd/no-follow、regular-file、读前后 pathname identity、单行/累计/深度上限任一失败都降级为空。

### 5. 小说工作区与集成

- 具名工作区及旧版根目录均须先检查元数据。显式非小说类型不能进入书架、命令行、后台任务、导入或回收站操作。缺少元数据的历史小说仍可使用。
- 当前产品保留独立 Web、HTTP 和通用 MCP。产品范围变更前的代码、数据和审计记录可按历史提交追溯。

### 6. 迭代与验收

- 每轮用 `iter-start` 建档；聚焦检查后至少 correctness 与 security/boundary 两个只读审查视角，修复并聚焦回归，再运行 canonical。
- implementation commit 上运行 `bash scripts/verify.sh`；通过后只允许 docs-only 收官提交。若完整验收暴露真实回归，按失败范围修复并完整重验。
- Acceptance Result 必须记录 implementation、测试数、profile、级别、审查范围、findings 处置和未修风险，不把 mock 或本地浏览器证据外推为 provider 验证。

## Operating Boundaries

- main 仅维护小说创作、续写及其通用接口。
- 历史 iteration 与 PROJECT_HISTORY 保留为审计记录，不代表 main 当前可运行能力。
- 不 push、不建 PR，除非用户另行明确要求。

## Open Gaps

- 独立 CLI 提取进程若同时遇到同一章缓存缺失，仍可能重复调用。执行前会复查已发布的结果。

1. iter168旧entity graph请求仍为 `submission_unknown`，无权威对账不得重提。iter170全新工作区真实3章通过；10–20章长跑仍未验证。
2. Web 仍是本机个人研究工具，未做公网身份认证、多租户隔离或服务级 SLA。
3. provider忽略输出token上限，严格费用边界未验证。评审临界评分波动可触发整章重生成；另有评审/分块进度、确认框章节范围、rolling坏条目/较早缺口待办。曾工作台状态读取失败后锁定，根因未复现；不能宣称所有UX/长跑问题消失。

## Next Candidates

1. 先寻找不产生新提交的 provider inspect/reconciliation 证据处理 iter168 entity graph unknown；若上游不提供查询，保持 `safe-blocked`，只能在用户再次明确授权后开全新 synthetic 链。
2. 下一轮优先评审稳定性及明确反馈驱动修订、细化长阶段进度，随后扩展10–20章跨窗口长跑；复用本次证据边界，不把评分反复抽样当内容改进。
3. 随标准验收检查当前小说产品的依赖边界。

## Recovery Commands

```bash
git status --short --branch
.venv/bin/python3 scripts/check_agent_harness.py
.venv/bin/python3 scripts/check_novel_only_boundary.py
bash scripts/verify.sh
```

`verify.sh` 不接受 `--book`，不继承 ambient workspace，固定在系统临时目录创建 synthetic novel workspace。

## Documentation Map

| 问题 | 权威位置 |
|---|---|
| 当前状态、缺口、下一步 | 本文 |
| 小说 9 阶段 SOP | 根 [`README.md`](../README.md#流水线-sop实时状态) |
| 阶段历史与长期教训 | [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md) |
| 逐轮证据 | [`iterations/README.md`](iterations/README.md) |
| 用户上手 | [`product/GETTING_STARTED.md`](product/GETTING_STARTED.md) |

## Maintenance Contract

- 收官时更新 `Current Snapshot`、`Latest Accepted Evidence`、`Open Gaps`、`Next Candidates` 和 `Latest Transition`。
- 当前事实以代码和测试为准，进度以本文为准，SOP 以 README 为准，历史原因以 iteration/PROJECT_HISTORY 为准。
- 不在本文复制逐轮完整验收日志；只保留会影响下一次接力判断的证据和边界。

## Latest Transition

iter172（2026-12-03）退役短剧入口和 Aeloon 专用集成。三路只读审查确认独立 Web 和 MCP 路径，补齐根目录 CLI 与导入源的类型校验，并清理本机专用启动项。实现 `57c7f40` 的离线标准验收通过，1999 tests / 15 steps / 85 秒。见 [iter172](iterations/iteration_172_retire_modules.md)。
