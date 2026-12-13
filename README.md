# 续 · Continuator

本地小说创作工作台。从一句立意开始原创，或导入有权使用的 TXT、EPUB，选择续写起点，确认故事走向，逐章写作和审稿。你可以对照细纲改稿，在重要剧情分歧处作决定。

[上手指南](docs/product/GETTING_STARTED.md) · [架构与代码导航](docs/ARCHITECTURE.md) · [当前进度与验收](docs/AGENT_HANDOFF.md) · [English](README_EN.md)

## 快速开始

在 macOS 或 Linux 终端执行。已有仓库可直接在项目根目录从创建虚拟环境开始。

```bash
git clone https://github.com/ARMANDSnow/make-ur-Agent-writer.git
cd make-ur-Agent-writer
python3 -m venv .venv
.venv/bin/python3 -m pip install -r requirements.txt
mkdir -p workspaces
OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1 .venv/bin/python3 main.py web
```

打开 [本地工作台](http://127.0.0.1:8765/)。端口占用时在最后一行末尾加 `--port 9999`，访问相应端口。终端按 Ctrl+C 停止服务。

- **原创**　在首页输入构想，确认书名，进入「设定 → 大纲 → 细纲 → 正文」。
- **续写**　拖入文件，导入后选择从哪一章结束处接着写。检查回查范围，修改长线、填写本次章数，再确认连写。
- **继续已有作品**　从书架进入，或按 ⌘ K / Ctrl K 快速跳转。修改正文后，从最早待复核章依次重新检查。

以上命令强制离线模拟，生成占位稿，无需密钥，不能评估真实文笔。启用真实模型会向所配置的服务商发送必要上下文，可能产生费用。详见[使用与费用](docs/product/GETTING_STARTED.md#7-查看用量和费用)。服务面向本机个人使用。

## 维护导航

| 想做什么 | 先读这里 |
|---|---|
| 理解产品能力和限制 | [产品说明](docs/product/PRODUCT_SPEC.md) |
| 沿一次请求找代码、数据和测试 | [系统架构](docs/ARCHITECTURE.md) |
| 排查费用、并发、恢复问题 | [工程经验](docs/ENGINEERING_LESSONS.md) |
| 接入外部客户端 | [HTTP 与 MCP](integrations/README.md) |
| 开发与验证 | [项目规则](AGENTS.md) · [当前交接](docs/AGENT_HANDOFF.md) |
| 追溯设计原因 | [阶段历史](docs/PROJECT_HISTORY.md) · [正式迭代](docs/iterations/README.md) · [归档](docs/archive/README.md) |

## 流水线 SOP（实时状态）

下表描述导入续写的九个阶段。原创从立意和设定开始。✅ 表示已有实现，真实模型的验证范围见[当前交接](docs/AGENT_HANDOFF.md#最近验收)。

| 阶段 | 动作 | 状态 |
|---|---|---|
| 1. 导入与标准化 | 确认根目录及目标工作区支持小说，导入并标准化原文 | ✅ |
| 2. 自动切章 | 消费规范化 txt，保留跨卷同名章，排除局部目录，生成 manifest 与置信度报告 | ✅ |
| 3. 知识抽取 | 校验作品和起点。Web 自动续写先整理截至起点的最近 10 章，按人物、伏笔、事件回查最多 4 章，展示覆盖范围和命中词 | ✅ |
| 4. 知识压缩与确认 | 自动续写按实际选中的章节生成资料。分步创作保留资料提案、人工确认、起点安全视图与单步取消 | ✅ |
| 5. 情节规划 | 作者确认长线后，每次最多细化 3 章。保留大纲版本、细纲指纹、跨章滚动规划以及追加前的缺口检查 | ✅ |
| 6. 写作 | 自动续写逐章检查新增主线或人物命运分歧，作者选择后重拟未写部分。沿用润色后检查、完整失败稿复用与明确拒稿受控恢复 | ✅ |
| 7. 审核 | 内外审共用判定规则；外审完成凭证、实际正文和当前计划一致后确认通过 | ✅ |
| 8. 关系更新 | proposal、conflict check、auto-advance；手改失效旧推进，伏笔凭证据确认 | ✅ |
| 9. 滚动下一章 | 按已审章节和伏笔期限推进到授权终点，保留长线。分步创作沿用预算与 runner/supervisor | 🟨 自动续写仍需验证真实模型表现和长篇稳定性 |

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

完整参数见 `.venv/bin/python3 main.py <command> --help`。

## 数据与验证

每部作品位于 `workspaces/<name>/`，其中 `小说txt/` 保存输入，`data/` 保存资料，`outputs/` 保存规划和稿件，`logs/` 保存运行记录。保留原文，使用工作台或提案确认路径修改设定。私有素材与衍生运行数据不提交。

完整工程验收在干净的实现提交上运行 `bash scripts/verify.sh`。它使用临时合成作品、强制离线，覆盖工作流检查、语法、单测、模拟流水线和预检，仅证明 `mock-functional`。普通改动的检查方式见[任务分级](AGENTS.md#任务分级)。
