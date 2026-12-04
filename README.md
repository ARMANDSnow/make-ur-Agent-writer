# Continuator / 续

当前状态、最新迭代与验收基线见 [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md)。

本地运行的多 agent 小说续写流水线。它将知识抽取、情节规划、正文生成、审稿和关系推进拆成可恢复步骤；开发与标准验收默认使用 mock，不产生计费模型请求。

中文 · [English](README_EN.md)

原作语料与运行产物不进仓库：`小说txt/`、`workspaces/*/小说txt/`、`data/`、`outputs/`、`logs/` 均已忽略。仓库只保存引擎、配置、测试和文档。

## 核心能力

- 小说原创与导入续写：权威 `creation_mode`、起点安全视图、知识提案、情节辩论、章节规划、写作与评审。
- 质量守门：当前 plan/run-context 指纹、5+1 reviewer、确定性 lint、预算/超时、文风漂移与受控重写。
- 长跑恢复：`write-book`、`drive-book`、supervisor、heartbeat/watchdog、workspace 写锁和断点续跑。
- 本地 Web：四阶段工作台、设定/大纲/细纲/正文编辑、任务恢复、搜索、版本比较和创作数据。
- 安全隔离：工作区类型、写操作意图、模型异常和日志读取均有边界检查。

当前验收基线、真实验证边界和下一步统一见 [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md)。

## 快速开始

```bash
git clone https://github.com/ARMANDSnow/make-ur-Agent-writer.git
cd make-ur-Agent-writer
python3 -m venv .venv
.venv/bin/python3 -m pip install -r requirements.txt
bash scripts/verify.sh
```

`verify.sh` 是唯一标准验收入口：无参数运行，固定使用项目虚拟环境，强制 mock/offline，并在系统临时 synthetic workspace 中执行 harness、novel-only 边界检查、一次全量单测、mock pipeline 和 preflight。脱敏 schema v3 结果写入 `outputs/harness/acceptance.json`；它只能产生 `mock-functional` 证据。

真模型配置仅放在本地 `.env`。先运行 `python3 main.py preflight`；任何真实 smoke 都需要本次明确授权。

## 接入一本书

```bash
python3 main.py workspace-init myBook
cp ~/your-novel.txt workspaces/myBook/小说txt/

python3 main.py --book myBook normalize
python3 main.py --book myBook split
python3 main.py --book myBook init-book --extract-limit 10

for name in global_facts entity_graph continuation_anchor style_examples personas; do
  python3 main.py --book myBook apply-bootstrap --name $name --confirm
done

python3 main.py --book myBook set-start-point <chapter_id_or_volume_id>
python3 main.py --book myBook debate
python3 main.py --book myBook plan-chapters --chapters 3 --force --require-start-point
python3 main.py --book myBook write-readiness --chapters 3
bash scripts/write_book.sh --book myBook --chapters 3
```

原创 workspace 可通过 Web 向导创建，不需要续写起点。导入续写 workspace 必须先选择起点。完整上手说明见 [`docs/product/GETTING_STARTED.md`](docs/product/GETTING_STARTED.md)。

## 本地 Web

```bash
python3 main.py web              # 127.0.0.1:8765
python3 main.py web --port 9999
```

在首页选择创建小说或打开书架。作品列表显示原创和导入续写，其他类型的作品不可访问。

## CLI 速查

| 命令 | 作用 |
|---|---|
| `workspace-{init,list,show,import-current}` | 小说 workspace 管理 |
| `epub-import` | EPUB 转 UTF-8 txt |
| `normalize` / `split` | 文本标准化与自动语言切章 |
| `init-book` / `apply-bootstrap` | 生成并确认知识提案 |
| `debate` / `plan-chapters` | 方向辩论与章节规划 |
| `write-book` / `write-readiness` | 生产写作与写前守门 |
| `review-chapter` / `chapter-status` | 单章复审与状态 |
| `apply-advance` | 关系推进审批/自动应用 |
| `foreshadowing list/resolve/ttl` | 查看伏笔、确认当前正文回收证据、调整期限 |
| `drive-book start/status/resume/stop/report` | 长程驱动与恢复 |
| `style-fingerprint` / `style-drift` | 文风 baseline、检测与报告 |
| `web --port 8765` | 本地小说工作台，支持在编辑正文时对照本章细纲 |
| `preflight` / `status` / `estimate-cost` | 守门、状态与成本 |

完整参数见 `python3 main.py <command> --help`。

## 流水线 SOP（实时状态）

首页和书架直接进入小说创作；CLI 导入和 Web 列表均先校验工作区类型，独立 MCP 可通过 HTTP 访问小说工作台。各阶段实时状态仅在流程能力变化时更新，最新验收基线见 [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md)。

| 阶段 | 动作 | 状态 |
|---|---|---|
| 1. 导入与标准化 | 确认根目录及目标工作区支持小说，导入并标准化原文 | ✅ |
| 2. 自动切章 | 消费规范化 txt，保留跨卷同名章，排除局部目录，生成 manifest 与置信度报告 | ✅ |
| 3. 知识抽取 | 在模型调用前校验所选章节和当前作品内的素材；抽取人物、事件、关系和事实，支持进度与取消 | ✅ |
| 4. 知识压缩与确认 | 五类 proposal、人工确认、起点安全视图；单步支持取消 | ✅ |
| 5. 情节规划 | 大纲人工版本、细纲指纹、跨章滚动规划；追加前检查已有章节和缺口 | ✅ |
| 6. 写作 | 多上下文 writer、润色后重检 lint、完整失败稿复用与明确拒稿受控恢复；force 失效后续旧记忆 | ✅ |
| 7. 审核 | 内外审共用判定规则；外审完成凭证、实际正文和当前计划一致后确认通过 | ✅ |
| 8. 关系更新 | proposal、conflict check、auto-advance；手改失效旧推进，伏笔凭证据确认 | ✅ |
| 9. 滚动下一章 | 当前稿记忆、逐章伏笔期限、保留远期计划、预算与 runner/supervisor | 🟨 真实 3 章及取消/超时后恢复通过；10–20 章与服务级稳定性待验证 |

## 项目状态

- **基础与质量闭环（iter001–079）**：完成小说基础链、起点安全、生产 runner、本地 Web 与长跑可靠性基础。
- **短剧支线与主线收敛（iter080–167）**：历史上同步发展短剧能力，完整基线固定在 `codex/short-drama` 分支，记录归档于 [`docs/archive/SHORT_DRAMA_HISTORY.md`](docs/archive/SHORT_DRAMA_HISTORY.md)；main 收敛为纯小说主线并升级 schema v3 标准验收。
- **小说 Web 重构与端到端可靠性（iter152–172）**：完成浅色中文 Web Phase A–E、权威 `creation_mode`、付费与安全边界加固、编辑版本与记忆恢复、真模型 3 章与恢复验证、CLI 与模块按域重组，以及退役残余短剧入口与 Aeloon 专用插件（保留独立 Web、HTTP 客户端与通用 MCP）。

最新离线验收与真实模型验证基线统一维护在 [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md)。

## 目录结构

```text
workspaces/<name>/
  小说txt/                 本地原始文本，不提交
  data/                    标准化、抽取、知识库、人工确认数据
  outputs/                 debate、draft、review 产物
  logs/                    LLM 与 job 审计日志

src/                       小说流水线与本地 Web
config/                    agent/model/linter/style 配置
scripts/                   verify、smoke、长跑入口
tests/                     mock 隔离测试
docs/AGENT_HANDOFF.md      当前状态与最新验收基线
docs/PROJECT_HISTORY.md    小说主线里程碑与通用教训
docs/iterations/           逐轮审计记录
docs/archive/              已退役领域与历史过程冷档
```

不要直接修改 `小说txt/` 原文。设定、关系、起点和风格样本通过 `manual_overrides` 或 proposal 审批路径维护。

## 文档导航

| 问题 | 文档 |
|---|---|
| 当前能力、缺口、最新验收 | [`docs/AGENT_HANDOFF.md`](docs/AGENT_HANDOFF.md) |
| 历史架构与通用工程教训 | [`docs/PROJECT_HISTORY.md`](docs/PROJECT_HISTORY.md) |
| 每轮计划、验收、审查 | [`docs/iterations/README.md`](docs/iterations/README.md) |
| 已退役领域与历史归档 | [`docs/archive/README.md`](docs/archive/README.md) |
| 上手操作 | [`docs/product/GETTING_STARTED.md`](docs/product/GETTING_STARTED.md) |
