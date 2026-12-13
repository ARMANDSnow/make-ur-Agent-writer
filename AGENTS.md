# 续（Continuator）项目入口

本地小说原创与续写工具，提供 Web、CLI、HTTP 和 MCP。新会话默认只读本文件与 [当前交接](docs/AGENT_HANDOFF.md)，再按任务定位源码和测试。用 `git status --short --branch` 确认工作区，保留用户改动。

## 按任务查资料

| 要解决的问题 | 从哪里开始 |
|---|---|
| 当前进度、阻塞、上次验证了什么 | [交接](docs/AGENT_HANDOFF.md)。实际行为以代码和测试为准 |
| 模块职责、数据流、改动入口和测试 | [架构](docs/ARCHITECTURE.md) |
| 使用步骤、产品承诺、九阶段流程 | [上手](docs/product/GETTING_STARTED.md) · [产品说明](docs/product/PRODUCT_SPEC.md) · [README](README.md#流水线-sop实时状态) |
| HTTP 客户端和 MCP | [集成](integrations/README.md) |
| 写作恢复、Web 并发、费用与数据安全 | 变更前查[相关工程经验](docs/ENGINEERING_LESSONS.md)对应小节 |
| 设计原因、历史证据 | [阶段决策](docs/PROJECT_HISTORY.md) → [正式迭代索引](docs/iterations/README.md)或 Git。退役功能见[归档](docs/archive/README.md) |

仅在用户明确指定时读仓库外计划。历史文档、任务记录中的路径不能授权访问私有内容。

## 不可越过的边界

- 不主动读写 `.env`、`小说txt/`、私有样本、`workspaces/`、`data/`、`outputs/`、`logs/`。禁止修改原文或提交原文、衍生数据。示例仅含 schema 和 `<用户填写>`。标准离线验证的合成数据与脱敏验收记录按下文处理。
- 意外发现疑似真实凭据立即停止。用户主动提供且明确授权的凭据仅限当次指定服务和用途，用后不保留。凭据不得回显、写入命令行、文件、日志、错误或提交。日志、错误和公开任务也不得泄露完整 prompt、签名 URL、凭据或服务商原始响应。
- 所有真实模型入口（含 real/debate/write smoke）逐次等用户明确授权。未授权止于离线预检。请求状态未知（`submission_unknown`）不得自动重提。真实配置由用户维护，模型名带 provider 前缀。
- 单测和工程验证强制 `OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1`，首次导入 LiteLLM 前固定内置价格表、跳过代理探测，禁止 discovery 触发联网或真实调用。可选风格、事实、关系图和续写锚点缺失时，裸仓库 mock 仍须可用。
- 只操作小说。显式非小说仅检查元数据，保留原目录与内容。损坏或未知类型拒绝访问。不要根据有无起点推断原创或续写。
- 只改任务所需文件。只在本地提交，不 push、不建 PR，除非用户明确要求。审查 Agent 只读，遵守相同私有路径禁区，禁止真实调用。

## 任务分级

开始前按实际风险选级，简述预期结果和验证方法。范围扩大及时升级，用户可指定级别。连续服务于同一目标的小改动可以一起交付。

| 级别 | 适用范围 | 最少动作 |
|---|---|---|
| L0 维护 | 文字、链接、注释等无行为变化 | 核对内容、链接与差异，通常一次提交 |
| L1 常规开发 | 局部功能、界面、普通修复 | 简短计划、聚焦测试，按风险增加浏览器验证、独立审查或全量验收，通常一次提交 |
| L2 重要迭代 | 工作流门禁、架构、核心写审、计费、数据安全、持久化与恢复、大范围联动 | 正式立项，至少正确性和安全边界两个独立只读 subagent 审查，按风险增加专项，再做标准验收与文档收官 |

L0/L1 不建迭代、不调 iter skill，用 Git 留存。L2 显式使用仓库 [iter-start](.agents/skills/iter-start/SKILL.md) 和 [iter-finish](.agents/skills/iter-finish/SKILL.md)。两份文件是流程唯一来源，Claude 同名入口仅允许软链接。不得为通过检查改写旧记录。

## 标准验证

聚焦检查用 `.venv/bin/python3`。先测改动面，再审查、复核发现并修复回归。需要全量时，先将实现、测试和工作流提交，确认工作树干净，再运行一次。

```bash
bash scripts/verify.sh
```

不传 `--book`。脚本隔离环境，在系统临时目录建合成小说工作区，包含工作流、小说边界、语法、全量单测、mock 流水线和预检。允许其验证产物，收官仅取 `outputs/harness/acceptance.json` 的脱敏验收字段。失败先修复再重验，禁止提前宣告通过。

验收分为安全阻断 `safe-blocked`、离线功能 `mock-functional`、本地端到端 `local-e2e`、授权真模型 `provider-validated`。标准脚本仅证明第二项。仅完整通过后更新交接的验收提交，随后只交文档并以 `.venv/bin/python3 scripts/check_agent_harness.py --closure` 检查。日常检查去掉 `--closure`，新增代码先按路径暂存。与上次验收有差异时不得沿用旧结果。

## 文档维护

状态变化才就地更新交接。操作、流程、架构、事故经验分别更新对应文档，不重复抄录验收数字。阶段决策按需写入历史。默认两文件合计目标 13 KiB，硬上限 40 KiB。
