# Agent Handoff

> 当前状态单一真源。阶段历史与通用教训见 [`PROJECT_HISTORY.md`](PROJECT_HISTORY.md)，逐轮证据见 [`iterations/README.md`](iterations/README.md)，已退役领域与过程冷档见 [`archive/README.md`](archive/README.md)。

## Current Snapshot

| 项目 | 当前事实 |
|---|---|
| 更新时间 | iter 177 / 2026-12-12 |
| Accepted implementation commit | `802f00d99fa2bf2cbb5ebdd4833f6ae271db27fd` |
| Active iteration | none（iter177 已收官） |
| 产品主线 | 小说原创与导入续写。导入后默认选起点、确认长线、自动连写。保留分步工作台、CLI、HTTP 客户端与通用 MCP（8 项小说工具） |
| 工作区边界 | 仅接受小说；缺元数据历史小说继续兼容，显式非小说与损坏元数据 fail-closed 隔离 |
| GitHub | [PR #4](https://github.com/ARMANDSnow/make-ur-Agent-writer/pull/4) 已合入 main（`b7dbc99`）。本轮在本地 `codex/iter174-writing-studio`，未推送 |

## Capability Map

| 领域 | 已有能力 | 当前边界 |
|---|---|---|
| 小说数据链 | normalize、split、extract、compress、五类 proposal、起点安全知识视图 | 原文和衍生运行数据保持 gitignored；不修改 `小说txt/` |
| 小说创作 | debate、chapter plan、writer、5+1 review、lint/rewrite、rolling/advance | 真实 3 章和恢复通过；长篇质量与 SLA 未证明 |
| 创作模式 | `workspace.json` schema v2 权威 `creation_mode`；原创/续写同源投影 | legacy 只读推断；损坏/未知 metadata fail-closed |
| 失败恢复 | 动态步骤安全中文、strict-approved 完成态、exact `retry_exhausted` / 完整软性 `external_review_reject` 受控恢复、当前稿审核后的 lint 失败归档与记忆恢复 | lost/unknown/`submission_unknown` 和一般失败不自动重提 |
| 长跑 | write-book、drive-book、supervisor、heartbeat/watchdog、预算、写锁、按全书进度补计划、逐章伏笔门禁 | 此前已用真模型验证 3 章，10–20 章真模型长跑尚未执行 |
| Web | 居中创作输入框、文件拖放、追加灵感、封面书架、快捷跳转、滑块选章、四阶段工作台、专注阅读、对照细纲改稿、任务与检查 | 桌面优先。已有设定、旧缓存或稿件的作品从分步工作台继续 |
| 自动续写 | 最近 10 章加定向回查至多 4 章，作者确认长线，按最多 3 章滚动细化。重大分歧写前暂停，选方案或自填后续写 | 默认授权 5 章，单次 1–200 章，累计最多 2,000 章。整理与连写分别有请求数和时限 |
| 用量 | 自动续写按本书、模型和 API 返回累计输入、缓存与输出，按本地单价估算费用，美元兑人民币按 6.7 换算 | 无需设置总金额。缺单价、结果或计量不明时停止。分步工作台与 CLI 保留原预算规则 |
| 安全边界 | mutation policy/intent、typed metadata-only provider failure、bounded no-follow JSONL、逐章 strict freshness、冻结计费 scope | 遥测/定价不可用时 fail-closed；`submission_unknown` 无自动出边 |
| 通用集成 | 独立 MCP 提供八项小说工具，复用 HTTP 客户端及 Bearer 认证 | 工具分发到本机 HTTP 已实测，真实宿主联调需单独验证 |

## Latest Accepted Evidence

- **最近离线标准验收（`mock-functional`）**　2026-12-12 在 `802f00d` 上通过 schema v3 / `canonical-novel-mock-offline`，2051 tests / 15 steps / 91 秒，run `cb4689a37fcf405e9387abd3b3417fd8`，`tracked_scope_clean=true`。
- **最近本地端到端（`local-e2e`）**　[iter177](iterations/iteration_177_centered_composer.md) 在隔离模拟服务与 Chromium 验证首页原创和文件导入，覆盖 19 个页面状态与 26 种窗口尺寸。核对模式切换、返回与快捷跳转、提交保护、滑块选章、编辑、任务和高对比度。生成、部分保存与恢复见 [iter174](iterations/iteration_174_writing_studio.md)。
- **最近真实模型验证（`provider-validated`，限单章）**　[iter174](iterations/iteration_174_writing_studio.md) 经授权，在独立临时工作区复用项目写作提示、时间锚与文字检查，调用官方 GPT-6 Luna 一次。返回完整，篇幅超出目标，人工抽查发现连续性问题。未修改项目价格表或验证 Web 付费连写。完整 3 章和恢复证据见 [iter170](iterations/iteration_170_novel_end_to_end_reliability.md)。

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
- 滚动规划按全书进度补齐下一窗口并保留远期计划。伏笔人工确认绑定当前正文、计划和审核，证据过期恢复门禁。
- 自动续写的长线独立于本次终点。待决定、重拟中或 `awaiting_check` 时跨入口阻断直写。前文变化后重新判断，起点或规划冲突时由作者明确转为分步接管。
- 写作完成态要求 durable 草稿、当前计划及外审完成凭证一致；同 hash 内审不证明外审完成。Reject、halt、重试耗尽或未知状态保留为可处理状态。
- 完整失败稿仅在阶段、hash 与上下文匹配后复用，仍须完整审核；明确外审软拒稿与 `retry_exhausted` 走显式单章归档重生成恢复，付费失败恢复须在写锁内绑定终端状态、上游 freshness、指纹、claim 与当前 job ownership，不得用普通 force 替代。

### 4. Web 与并发边界

- 保存只确认实际提交的字段值及 DOM 身份；保存中新增输入仍 dirty，异步刷新拒绝过期响应。
- 先处理未保存的编辑，仅离开或切书时再检查活动任务。选择放弃后仍可在任务提示中取消离开，最终离开前保留编辑标记。
- hydration、任务或 metadata 未知时禁用 mutation；lost/404/坏状态停止轮询且零重提。
- 文件 identity 检查覆盖实际写入窗口；回收站破坏性操作使用锁、nofollow parent fd、inode 二次匹配与 dir-fd。
- 日志与 preflight 应复用有界读取器，检查目录、文件类型和路径一致性。创作数据的旧聚合路径仍需单独收敛。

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
3. 自动续写的回查依赖关键词，可能漏掉早期伏笔。真模型的分歧识别、长篇连贯性和 API 计量与账单差异待验证。Web 限本机个人使用，未做公网认证、多租户隔离或服务级 SLA。
4. provider 忽略输出 token 上限，严格费用边界未验证；评审临界评分波动可触发整章重生成；另有评审/分块进度、确认框章节范围、rolling 坏条目/较早缺口待办，以及一次未复现的工作台状态读取失败后锁定。
5. 文字检查未覆盖章节目标上限与道具交接一致性。`insights.py` 仍直接读取日志、返回模型标识，前端隐藏无法替代接口过滤。

## Next Candidates

1. 先寻找不产生新提交的 provider inspect/reconciliation 证据处理 iter168 entity graph unknown；若上游不提供查询，保持 `safe-blocked`，仅在用户再次授权后开全新 synthetic 链。
2. 仅在用户逐次明确授权后，用真模型和全新合成作品验证自动续写短程流程，关注起点、分歧时机与用量对账。随后改善评审稳定性、长阶段进度，再验证跨窗口真实长跑。
3. 以合成样本补齐篇幅上限、道具交接和人物承诺的一致性评测。单独审计创作数据的日志读取与字段过滤。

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

2026-12-12 [iter177](iterations/iteration_177_centered_composer.md) 首页改为居中创作输入框，原创和续写沿用确认向导。支持追加灵感、拖入文件、返回保留草稿和快捷切换。桌面导航、几何书封、分段筛选及对照编辑样式同步更新，操作见[上手指南](product/GETTING_STARTED.md)。
