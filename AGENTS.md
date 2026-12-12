# AGENTS.md - 项目入口

> 所有 agent 进入仓库先读本文件；随后读 `docs/AGENT_HANDOFF.md`和`docs/PROJECT_HISTORY.md`。其它历史文档按任务需要查阅，不再作为每次 session 的默认上下文。

## 项目与边界

Dragon Raja AI Continuer 是面向任意小说的原创与续写研究项目。当前产品提供 CLI、本地 Web 工作台及通用 MCP 工具。

- **禁止修改 `小说txt/` 原文**。原文及其衍生数据只用于本地处理，不进入仓库。
- 默认 `OPENAI_MODEL=mock`，无 key、无计费模型请求即可完成工程验证；mock 会在 LiteLLM 首次导入前强制使用内置 cost map 并跳过代理探测，保持严格离线。真实模型仍按既有 provider/代理配置运行。
- 真模型配置由用户维护在 `.env`；模型名必须包含 provider 前缀，例如 `deepseek/deepseek-chat`。

## 新 Session 读取顺序

1. 本文件：长期规则、验证方式、路径。
2. [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md)：唯一当前状态、缺口、下一步和最新验收基线。
3. [`docs/PROJECT_HISTORY.md`](docs/PROJECT_HISTORY.md)：阶段级项目记忆、长期决策和工程教训。
4. 仅在本轮实施或追溯证据时读 [`docs/iterations/README.md`](docs/iterations/README.md) 与最新/相关 iteration 文档；不要默认加载全部历史。
5. 用户明确指向仓库外计划时再读 `~/.claude/plans/docs-rosy-wadler.md`；文件不存在则以用户当前指令为准，不自行补造计划。

权威性顺序：当前行为以代码和测试为准；当前进度以 handoff 为准；节点级 SOP 以 README 为准；历史原因以 iteration 文档为准。

## 迭代工作流

- 每轮实现必须显式使用 `iter-start` 和 `iter-finish`。
- 仓库内 `.agents/skills/{iter-start,iter-finish}` 是项目 workflow 的唯一真源；不得在用户目录或 `.claude/skills/` 维护独立副本（若为 Claude Code 保留 `.claude/skills/iter-{start,finish}` 入口，必须为指向 `.agents/skills/` 对应目录的软链接）。
- iteration 文档固定 8 段：`Context / Plan / Acceptance / Implementation Notes / Acceptance Result / 文件变更汇总 / 不在本轮范围 / Notes`。
- `iter-start` 新建当轮文档并更新 iteration 索引。
- `iter-finish` 先跑聚焦检查，再完成只读多视角审查与修复，最后只跑一次标准全量验收；常规收官只回填当轮记录并**就地更新** `docs/AGENT_HANDOFF.md`（9 阶段 SOP 实际变化才更新 `README.md`；仅当 `Knowledge Promotion` 明确选中 `docs/PROJECT_HISTORY.md` 或确有阶段里程碑折叠时才更新 `PROJECT_HISTORY.md`）。
- 默认必读三文件（`AGENTS.md` + `docs/AGENT_HANDOFF.md` + `docs/PROJECT_HISTORY.md`）UTF-8 合计目标 ≤ 35 KB，硬上限 40 KB（由 `scripts/check_agent_harness.py` 强制检查）；已退役领域与过程快照归档至 `docs/archive/`。
- 收官默认至少两个独立只读 subagent：correctness 与 security/boundary。Web、runner、多 workspace、真模型或计费入口按风险增加视角。
- 验收结论固定分为 `safe-blocked`、`mock-functional`、`local-e2e`、`provider-validated`；标准 `verify.sh` 使用 novel-only schema v3/profile，只能产生 `mock-functional`，不得据此宣称真实 provider 已验证。
- 只 commit，不 push，等待用户验收。

## 工程铁律

1. **凭据安全**：意外发现疑似真实凭据立即停止。用户主动提供且明确授权当次使用时，仅限指定服务和用途，用后不保留。不得主动读写 `.env`。凭据不得回显或写入命令行、文件、日志、错误、公开 job 投影或提交。日志、错误和公开 job 投影也不得泄露完整 prompt 或签名 URL。
2. **版权边界**：不得主动读取、写入或提交 `小说txt/`、私有样本与原文片段。示例文件只放 schema 和 `<用户填写>` 占位符。
3. **测试隔离**：单测必须是 mock；任何让 `unittest discover` 触发真模型的改动都是 bug。
4. **Graceful degrade**：可选的 style examples、global facts、entity graph、continuation anchor 缺失时，mock 裸仓库仍须跑通。
5. **真模型需逐次授权**：`scripts/{real,debate,write}_smoke.sh` 及任何真实文本模型入口，必须等用户明确授权。
6. **范围收敛**：不顺手改计划外文件；真实运行暴露的阻塞 bug 可例外，但必须在 iteration 中记录。
7. **记忆与 SOP 实时性**：`README.md` 通过固定链接指向 `AGENT_HANDOFF.md`，不写逐轮 iter 数字或复制验收测试数，仅在 9 阶段 SOP 或产品能力变化时更新；handoff 只在一处维护最新验收摘要并区分离线与真模型验证；`PROJECT_HISTORY.md` 只维护阶段里程碑与通用教训，不堆逐轮索引或验收日志。
8. **收官审查**：优先使用内置代码/安全审查能力，并完成至少两个只读 subagent 视角。记录范围、结论、主线程复核和未修风险。
9. **审查边界**：subagent 不得改文件、跑真模型、触碰 `.env`、`data/`、`outputs/`、`logs/` 或 `小说txt/`。
10. **作品边界**：只创建、枚举和操作小说作品。遇到显式非小说类型时仅检查元数据，保留其原有目录和内容。

## 标准验证

收官顺序固定为：聚焦测试/静态检查 → 多视角只读审查 → 修复 findings 并做聚焦回归 → 最终一次全量标准验证。不要在审查前先跑耗时的 `verify.sh`，以免修复后重复跑全量；最终全量失败时再按失败范围修复并重验。

```bash
bash scripts/verify.sh
```

`scripts/verify.sh` 固定使用项目 `.venv/bin/python3`，依次执行 harness 检查、语法检查、一次全量单测、mock pipeline 与 preflight，并写入 gitignored 的 `outputs/harness/acceptance.json`。其 `data/`、`outputs/`、`logs/` 验证产物已获默认授权；不得因此读取用户私有样本，也不得切换到真模型。聚焦 Python 检查同样使用 `.venv/bin/python3`。

canonical `verify.sh` 不接受 `--book`，不继承 ambient workspace，并在系统临时目录使用 synthetic workspace。收官实现/测试/workflow 先形成 implementation commit，在该 commit 上验收；随后只允许 docs-only 收官提交。

真模型 smoke 入口仅供获授权后使用：

```bash
bash scripts/real_smoke.sh
bash scripts/debate_smoke.sh
bash scripts/write_smoke.sh
```

## 关键路径

```text
main.py                  CLI 入口
src/                     小说流水线、runner 与 Web
config/                  agent/model/linter/style 配置
scripts/                 verify、harness checker、mock/real smoke、长跑入口
tests/                   mock 隔离测试
docs/AGENT_HANDOFF.md    当前状态单一真源
docs/PROJECT_HISTORY.md  小说主线里程碑与通用教训
docs/iterations/         每轮审计记录，按需读取
docs/archive/            已退役领域与历史过程冷档
workspaces/<name>/       每书本地隔离目录，内容不提交
data/ outputs/ logs/     legacy/mock 与本地产物，均 gitignored
```

涉及产品使用读 `docs/product/GETTING_STARTED.md`；涉及通用 MCP 或 HTTP 客户端读 `integrations/README.md`。

## 排障顺序

- 先确认 `OPENAI_MODEL=mock`，再复现聚焦测试。
- 行为与文档不一致时，以代码/测试为准并修正文档。
- 历史决策不清楚时，在 iteration 索引中定位相关轮次，不回读整个 handoff 历史。
- 真模型失败仅在已授权范围内检查脱敏日志；未授权时停在 preflight。
- 无法从代码、测试、handoff 或相关 iteration 得出结论时，再向用户确认。
