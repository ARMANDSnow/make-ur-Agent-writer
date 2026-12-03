# Agent Handoff

> 当前状态单一真源。阶段历史与通用教训见 [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md)，逐轮证据见 [`iterations/README.md`](iterations/README.md)，已退役领域与过程冷档见 [`archive/README.md`](archive/README.md)。

## Current Snapshot

| 项目 | 当前事实 |
|---|---|
| 更新时间 | iter 172 / 2026-12-03 |
| Accepted implementation commit | `b5fe6351a00f7e332654f1d6ea2e255c5a757c01` |
| Active iteration | none（iter172 已收官） |
| 产品主线 | 小说原创与导入续写；保留独立本地 Web、HTTP 客户端与通用 MCP（8 项小说工具） |
| 工作区边界 | 仅接受小说；缺元数据历史小说继续兼容，显式非小说与损坏元数据 fail-closed 隔离 |
| GitHub | main 已同步至 iter172 收官基线；后续本地改动仅 commit 不 push，待用户验收 |

## Capability Map

| 领域 | 已有能力 | 当前边界 |
|---|---|---|
| 小说数据链 | normalize、split、extract、compress、五类 proposal、起点安全知识视图 | 原文和衍生运行数据保持 gitignored；不修改 `小说txt/` |
| 小说创作 | debate、chapter plan、writer、5+1 review、lint/rewrite、rolling/advance | 真实 3 章和恢复通过；长篇质量与 SLA 未证明 |
| 创作模式 | `workspace.json` schema v2 权威 `creation_mode`；原创/续写同源投影 | legacy 只读推断；损坏/未知 metadata fail-closed |
| 失败恢复 | 动态步骤安全中文、strict-approved 完成态、exact `retry_exhausted` / 完整软性 `external_review_reject` 受控恢复、当前稿审核后的 lint 失败归档与记忆恢复 | lost/unknown/`submission_unknown` 和一般失败不自动重提 |
| 长跑 | write-book、drive-book、supervisor、heartbeat/watchdog、预算、写锁、按全书进度补计划、逐章伏笔门禁 | 真实 3 章通过；10–20 章 capstone 尚未执行 |
| Web | 四阶段工作台、编辑、任务恢复、搜索、版本与创作数据；响应式 Phase A–E、保存版本快照、单步取消 | 本地个人研究工具，不是公网多租户产品 |
| 安全边界 | mutation policy/intent、typed metadata-only provider failure、bounded no-follow JSONL、逐章 strict freshness、冻结计费 scope | 遥测/定价不可用时 fail-closed；`submission_unknown` 无自动出边 |
| 通用集成 | 独立 MCP 提供八项小说工具，复用 HTTP 客户端及 Bearer 认证 | 工具分发到本机 HTTP 已实测，真实宿主联调需单独验证 |

## Latest Accepted Evidence

- **最近离线标准验收（`mock-functional`）**：2026-12-03 记忆体系与 harness 门禁维护基线 `3e6e021`（在干净基线 `b4e8ec1` 验收），schema v3 / `canonical-novel-mock-offline`，2002 tests / 15 steps / 91 秒，run `b5217ebf54f84836bdf374564b434c54`，`tracked_scope_clean=true`（最近功能迭代 iter172 基线为 `57c7f40`）。
- **最近本地端到端（`local-e2e`）**：iter172 在合成工作区通过本机回环 HTTP 验证首页、书架、向导与两条 404，并通过 MCP 分发器调用书目列表（见 [iter172](iterations/iteration_172_retire_modules.md)）；iter171 已在本机验证原创与续写的准备/规划/写盘及书架搜索、编辑保存、侧栏与三视口响应。
- **最近真实模型验证（`provider-validated`）**：iter170（`5882a33`）在全新工作区完成有界 3 章续写、严格外审、跨章记忆与取消/超时恢复，完成范围再次续写零模型调用（详录见 [iter170](iterations/iteration_170_novel_end_to_end_reliability.md)）。10–20 章长跑、质量稳定性及服务级 SLA 仍未证明。

## Retained Working Memory

### 1. 权威状态与小说模式

- workspace 选择先验证名称、根目录 identity、metadata 状态与 supported type；损坏或不支持类型拒绝访问。
- 小说来源由 `workspace.json` 的 `creation_mode` 决定。原创无起点正常；导入续写无起点仍是续写，不得反推模式。
- overview、workbench、readiness、runner 和任务创建必须消费同一服务端投影，不能各自猜测阶段。

### 2. 安全与隐私

- 不主动读取 `.env`、`小说txt/`、私有 workspace、`data/`、`outputs/` 或 `logs/`。公开错误与 job 投影不含完整 prompt、签名 URL、凭据或 provider raw。
- 默认保留用户代理；仅显式 `DRAGON_RAJA_PROXY_MODE=sandbox-63501` 才适配本地隧道，失败保留原代理。
- mock 须在 LiteLLM 首次导入前固定本地 cost map 并跳过代理探测；unittest discovery 触发真实调用是严重回归。
- 所有真实模型入口逐次授权；标准 `verify.sh` 只能证明 `mock-functional`。
- 真实模型须有显式本地定价才能在请求前预留最坏费用；日志/计费 sink 降级后阻断下一次付费请求和 settlement。

### 3. 写作、评审与恢复

- 本地边界必须兜底空 ballot、缺字段、近似 JSON、布尔冒充整数、NaN/Infinity 与截断，不能依赖 prompt 自律。
- 手改正文先失效当前章及后续章记忆；按章复审后用当前正文摘录恢复记忆，旧实体推进保留为失效历史；审核通过但记忆更新失败仍不可完成。
- 滚动规划按全书进度补齐下一窗口并保留远期计划；伏笔人工确认绑定当前正文/计划/审核，证据过期恢复门禁。
- 写作完成态要求 durable 草稿、当前计划及外审完成凭证一致；同 hash 内审不证明外审完成。Reject、halt、重试耗尽或未知状态保留为可处理状态。
- 完整失败稿仅在阶段、hash 与上下文匹配后复用，仍须完整审核；明确外审软拒稿与 `retry_exhausted` 走显式单章归档重生成恢复，付费失败恢复须在写锁内绑定终端状态、上游 freshness、指纹、claim 与当前 job ownership，不得用普通 force 替代。

### 4. Web 与并发边界

- 保存只确认实际提交的字段值及 DOM 身份；保存中新增输入仍 dirty，异步刷新拒绝过期响应。
- dirty 与 active job 为有序守门：同 workspace 先处理 dirty，离开/切书才处理 active job。
- hydration、任务或 metadata 未知时禁用 mutation；lost/404/坏状态停止轮询且零重提。
- 文件 identity 检查覆盖实际写入窗口；回收站破坏性操作使用锁、nofollow parent fd、inode 二次匹配与 dir-fd。
- 日志与 preflight 仅通过共享 bounded reader 读取（dir-fd/no-follow、regular-file、读前后 pathname 一致性及行/累计/深度上限），任一失败降级为空。

### 5. 小说工作区与迭代门禁

- 具名工作区与旧版根目录均须先查元数据；显式非小说类型无法进入书架、CLI、后台任务、导入或回收站，缺元数据旧小说兼容。
- 每轮用 `iter-start` 建档；收官顺序为聚焦检查 → 至少 correctness 与 security/boundary 两路只读审查与修复 → implementation commit → 唯一一次 `bash scripts/verify.sh` → docs-only 收官提交。

## Operating Boundaries

- main 仅维护小说创作、续写及其通用接口；历史短剧基线保留在 `codex/short-drama`。
- 历史 iteration、PROJECT_HISTORY 与 archive 保留为审计记录，不代表 main 当前可运行能力。
- 只 commit 不 push，不建 PR，除非用户另行明确要求。

## Open Gaps

1. 独立 CLI 提取进程若并发遇到同一章缓存缺失，仍可能重复调用（执行前会复查已发布结果）。
2. iter168 旧 entity graph 请求仍为 `submission_unknown`，无权威对账不得重提；iter170 全新工作区真实 3 章通过，10–20 章长跑仍未验证。
3. Web 仍是本机个人研究工具，未做公网认证、多租户隔离或服务级 SLA。
4. provider 忽略输出 token 上限，严格费用边界未验证；评审临界评分波动可触发整章重生成；另有评审/分块进度、确认框章节范围、rolling 坏条目/较早缺口待办，以及一次未复现的工作台状态读取失败后锁定。

## Next Candidates

1. 先寻找不产生新提交的 provider inspect/reconciliation 证据处理 iter168 entity graph unknown；若上游不提供查询，保持 `safe-blocked`，仅在用户再次授权后开全新 synthetic 链。
2. 优先改善评审稳定性及明确反馈驱动修订、细化长阶段进度，随后推进 10–20 章跨窗口长跑。
3. 随标准验收持续检查当前小说产品的依赖边界。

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
| 当前状态、最新验收、缺口、下一步 | 本文 |
| 小说 9 阶段 SOP | 根 [`README.md`](../README.md#流水线-sop实时状态) |
| 小说主线架构原因与通用教训 | [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md) |
| 逐轮证据与完整改动清单 | [`iterations/README.md`](iterations/README.md) |
| 已退役领域与历史过程冷档 | [`archive/README.md`](archive/README.md) |
| 用户上手 | [`product/GETTING_STARTED.md`](product/GETTING_STARTED.md) |

## Maintenance Contract

- 常规收官只维护当轮 iteration 与本文：就地更新 `Current Snapshot`、`Latest Accepted Evidence`（唯一验收摘要位置，区分离线验收与真实模型验证）、`Open Gaps`、`Next Candidates` 与 `Latest Transition`；`Capability Map` 与 `Retained Working Memory` 仅在能力或长期边界实际变化时修订。
- `README.md` 仅在 9 阶段 SOP 或产品能力实际变化时更新；`PROJECT_HISTORY.md` 仅在 `Knowledge Promotion` 明确选中它或阶段里程碑折叠时更新。
- 默认必读三文件（`AGENTS.md` + `AGENT_HANDOFF.md` + `PROJECT_HISTORY.md`）UTF-8 合计目标 ≤ 35 KB，硬上限 40 KB（由 `check_agent_harness.py` 强制校验）。

## Latest Transition

2026-12-03（在 iter172 收官后未另起迭代）：完成项目记忆体系瘦身与 harness 升级——将短剧专属历史、65 条纯短剧逐轮索引与 4 份历史过程文档归档至 [`archive/`](archive/README.md)，默认必读三文件压至 ~32 KB，README 改为固定链接指向本文，本地 `.claude/skills/` 改为指向 `.agents/skills/` 的软链接，并在 `check_agent_harness.py` 增加 40 KB 体积硬上限、README 摘要拦截与软链门禁。最近功能迭代仍为 [iter172](iterations/iteration_172_retire_modules.md)。
