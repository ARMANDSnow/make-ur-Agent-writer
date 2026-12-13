# 续的系统架构

维护时先问两个问题。**谁决定下一步？哪些文件证明这一步做完了？** 自动续写、分步工作台和长程驱动各自决定下一步，共用规划、写审和作品数据。先沿入口找到调度代码，再检查它调用的领域模块。

[入口](#入口与调度) · [自动续写](#跟一次自动续写) · [分步与长程](#分步创作与长程驱动) · [写作与评审](#一章怎样才算写完) · [数据](#一部作品保存了什么) · [改动索引](#按任务找代码和测试)

## 入口与调度

```mermaid
flowchart TD
    UI["浏览器"] --> HTTP["web/server.py → routes.py"]
    MCP["MCP 工具"] --> OPS["novel_ops → novel_client"]
    OPS --> HTTP
    HTTP -->|提交任务| Jobs["web/jobs.py"]
    HTTP -->|同步编辑与查询| Files["作品数据与状态"]
    CLI["main.py → src/cli"] --> Steps["准备资料、辩论、规划"]
    Jobs --> Steps
    Jobs --> Guided["continuation.py 自动续写"]
    CLI --> Driver["book_driver.py 长程驱动"]
    Driver -->|子进程| Steps
    Driver -->|子进程| Runner["book_runner.py 逐章执行"]
    CLI --> Runner
    Jobs --> Runner
    Guided -->|回查和细化| Plan["资料与细纲模块"]
    Steps --> Plan
    Guided --> Runner
    Plan --> Files
    Runner --> Review["writer.py → reviewer.py"]
    Review --> Files
    Runner --> Files
```

- **命令行**　[main.py](../main.py) 提取全局 `--book`，再由 [src/cli](../src/cli/) 的 workspaces、ingest、writing、runs、diagnostics 注册命令。解析参数后加载运行配置、校验目标作品、调用处理函数。工作区管理命令自行解析目标。
- **浏览器**　[server.py](../src/web/server.py) 用标准库线程式 HTTP 服务接收请求。写操作先校验请求格式、来源、身份和意图。[routes.py](../src/web/routes.py) 分发页面与 API，[templates.py](../src/web/templates.py) 和 [assets](../src/web/assets/) 负责页面与交互。选择作品后，处理线程和后台线程各自进入 [use_workspace](../src/web/workspace_ctx.py)，避免跨书共享进程环境变量。
- **后台任务**　[job_params.py](../src/web/job_params.py) 校验参数，[job_policy.py](../src/web/job_policy.py) 定义创作模式约束和各步额度。[jobs.py](../src/web/jobs.py) 的 `start_job` 复查元数据、登记任务，`_worker` 在取消、时间、模型配置、请求数和预算约束下调用对应步骤。界面轮询公开任务状态。任务执行成功和整本作品写完是两个判断。
- **外部客户端**　[MCP 分发](../integrations/mcp_server/tools.py) → [操作编排](../integrations/novel_ops/ops.py) → [HTTP 客户端](../integrations/novel_client/client.py) → 本机 API。`novel_auto` 按分步工作台阶段推进，遇到待选起点返回提示。接入方式见[集成说明](../integrations/README.md)。

## 跟一次自动续写

以新导入作品、确认写 5 章为例。起点是原文最后纳入前情的章节。下图中的第 1 章是起点之后新写的第一章。

```mermaid
sequenceDiagram
    actor A as 作者
    participant W as Web 与任务
    participant C as continuation
    participant K as 前情与规划
    participant R as 逐章写审
    A->>W: 导入 TXT 或 EPUB
    W->>K: 本地规范化、切章
    A->>W: 选择起点、确认整理
    W->>C: continuation-prepare
    C->>K: 起点内选章、回查、重建资料
    K-->>A: 覆盖范围与建议长线
    A->>W: 修改并确认走向，授权写 5 章
    W->>C: continuation-write
    loop 逐章直到本次终点
        C->>K: 需要时细化最多 3 章
        C->>C: 检查前文记忆、伏笔、就绪与剧情分歧
        alt 需要作者决定
            C-->>A: 保存问题并结束本次任务
            A->>W: 选择方案或自填决定
            W->>C: 新任务重拟未写部分并重查
        else 可以继续
            C->>R: 写一章并审核
            R-->>C: 核对章节凭证与记忆，成功才推进
        end
    end
    C-->>A: 已达终点，保留长期走向
```

1. [wizard.py](../src/web/wizard.py) 处理文件和原创入口。导入任务调用 [prepare_source](../src/auto_pipeline.py) 做规范化和切章。此时无需模型，也没有替作者决定从哪章续。
2. [continuation_reading.py](../src/continuation_reading.py) 的 `source_prefix` 截取起点及以前的目录，`prepare` 抽取最近 10 章，并按人物、伏笔、事件关键词回查最多 4 章。结果交给 `rebuild_for_start`，选中范围传给压缩、角色卡、关系图等步骤。最终返回命中记录和主线、结局方向、人物命运。关键词可能漏掉早期线索。
3. [continuation.py](../src/continuation.py) 的 `run` 在作品写锁内复核模式，`_run_locked` 检查请求版本和允许动作，在模型调用前保存运行态。作者确认后，`_publish_arc` 直接写入长线和来源记录，记录的聚合方式为 `author`。这条路径无需多角色辩论投票。
4. `through` 是本次累计终点，`written` 是已确认进度。`_window` 调用 [generate_chapter_plan](../src/plot_planner.py)，正常按 3+2 细化。`_write` 每章重查前文记忆、伏笔、就绪与分歧。已持有写锁时调用 runner 内部的单章执行函数，使用 mid 档并要求外审。
5. [continuation.js](../src/web/assets/continuation.js) 展示服务端 `view()` 的结果。排查时同时看持久状态和 `_phase` 根据当前文件计算的状态。刷新页面只读状态，不能重放提交。

| 看到的状态 | 优先查什么 |
|---|---|
| `existing` / `changed` | 旧资料、稿件、起点或规划版本。仅符合条件的已失效分歧允许作者明确转入分步创作 |
| `choice` / `recheck` | 待决定问题及前文记忆是否变化。决定写入后重拟未写部分，等待检查时禁止另一路直写 |
| `review` / `paused` | 从最早待复核稿和停止原因开始。先核实是否已有草稿，取消后继续沿用原终点 |
| `unknown` | 请求结果或计量无法确认。保留现场并对账，禁止把重试、强制写作或接管当作恢复手段 |
| `done` | 只表示本次范围完成，可在已确认长线上追加章节 |

## 分步创作与长程驱动

| 场景 | 谁调度 | 关键差异 |
|---|---|---|
| 原创 | [wizard.py](../src/web/wizard.py)、[premise_expansion.py](../src/premise_expansion.py)、分步工作台 | 保存立意，可选扩写设定。原创无续写起点，扩写稿与原始立意分开 |
| 分步续写 | [workbench.js](../src/web/assets/workbench.js)、Web 任务或 CLI 单步命令 | 逐项处理资料、大纲、细纲和正文。可逐项确认提案。CLI 全量生成六类资料，按起点重建只处理角色卡、关系图和锚点。变更起点后重建相关资料 |
| 批量准备与写作 | [auto_pipeline.py](../src/auto_pipeline.py) 的 `run_auto_pipeline` | 组合准备、辩论、规划和写作步骤。与 Web 的长线确认、分歧暂停流程分开 |
| 写指定章节 | [book_runner.py](../src/book_runner.py) 的 `run_write_book` | 获取写锁，检查已有章节与上游状态，决定跳过、补审、继续或阻断 |
| 长程分段 | [book_driver.py](../src/book_driver.py) 的 `run_driver` | 拆分区间，用 CLI 子进程执行各步，记录进度、事件、心跳和预算。先看 `drive-book status` 再决定能否恢复 |

**起点保护有两种方式。** [start_point.py](../src/start_point.py) 解析起点并核对指纹，[kb_view.py](../src/kb_view.py) 过滤知识。CLI 的可选 `ingest-to-start` 还会重建并裁剪规范化副本与目录，保留原始文件。普通 Web 上传先切完整目录，自动续写在选章时限制范围。过滤无法排除模型预训练记忆。

## 一章怎样才算写完

| 职责 | 入口与判断依据 |
|---|---|
| 从原文提取资料 | [extractor.py](../src/extractor.py) 分章抽取，[compressor.py](../src/compressor.py) 压缩知识。[auto_bootstrap.py](../src/auto_bootstrap.py) 生成提案，[cli_apply_bootstrap.py](../src/cli_apply_bootstrap.py) 确认应用。提案已保存不等于设定已生效 |
| 确定方向与细纲 | [debater.py](../src/debater.py) 在分步路径汇总主角、关系、伏笔、世界观、风格、读者等视角。[persona_loader.py](../src/persona_loader.py) 绑定角色设定。[chapter_plan.py](../src/chapter_plan.py) 校验章节结构、追加边界与指纹 |
| 写作和内审 | [writer.py](../src/writer.py) 组合当前细纲、设定、前情和风格信息，写稿并做文字检查、内审与有限改写。[linter.py](../src/linter.py) 执行本地规则，[style_drift.py](../src/style_drift.py) 检测文风偏移 |
| 审核与处置 | [reviewer.py](../src/reviewer.py) 组织五个投票视角和一个改写顾问。顾问只提建议。[review_tier.py](../src/review_tier.py) 提供票数与分数阈值，[runner_panel.py](../src/runner_panel.py) 处理运行中的拒稿。角色和限制见 [agents.yaml](../config/agents.yaml) |
| 认定完成 | [chapter_status.py](../src/chapter_status.py) 的 `chapter_status` 与 `classify_disposition` 区分跳过、补审、重写与阻塞。严格模式核对稿件、上下文及外审完成标记。内审通过或文件存在都不足以证明完成 |
| 推进记忆 | [chapter_summary.py](../src/chapter_summary.py) 管理近期摘要和旧章压缩，[entity_advance.py](../src/entity_advance.py) 处理关系变更提案。[foreshadowing.py](../src/foreshadowing.py) 用登记、期限和确认凭证跟踪伏笔 |

**例子：改了第 2 章后，第 4 章写不动。** [story_memory.py](../src/story_memory.py) 的 `invalidate_from` 在覆盖稿件前标记第 2 章及后续记忆失效。先复审第 2 章，再复审第 3 章。`refresh_after_review` 核对当前正文哈希、审核和上下文，使用首尾摘录恢复记忆，旧关系推进留作失效历史。恢复失败时保留标记，不能直接跳到第 4 章。

## 一部作品保存了什么

具名作品根目录是 `workspaces/<name>/`。以下为[路径定义](../src/paths.py)与模块约定，排障使用合成作品。不要直接读写用户作品。

| 相对位置 | 作用 |
|---|---|
| `workspace.json` | [workspace_meta.py](../src/web/workspace_meta.py) 管理作品类型和 `creation_mode`。原创为 `greenfield`，导入为 `continuation` |
| `小说txt/` | 原始输入，派生处理保留原文 |
| `data/normalized_texts/`、`data/chapter_manifest.json` | 规范化文本与原文章节、行区间的映射 |
| `data/extracted_jsons/`、`data/knowledge_base/`、`data/proposals/` | 逐章抽取、压缩知识与候选材料 |
| `data/manual_overrides/`、`data/entity_graph.json`、`data/foreshadowing_registry.json` | 起点、事实、角色卡、锚点、实体状态和伏笔登记，起点文件为 `start_chapter.json` |
| `outputs/continuation.json`、`outputs/continuation_usage.json` | 自动续写状态与按作品累计的模型用量 |
| `outputs/debate/` | `outline.md` 大纲、`decisions.json` 决定依据、`chapter_plan.json` 细纲 |
| `outputs/drafts/`、`outputs/reviews/` | 正文、元数据、失败记录、滚动摘要与逐章审核报告 |
| `logs/driver/` | 长程驱动的进度、事件和心跳。与自动续写的进度分开 |

## 按任务找代码和测试

从表中选最小相关用例，再按影响扩展。测试文件均位于 [tests](../tests/)。

| 维护目标 | 首先查看 | 聚焦测试模块 |
|---|---|---|
| 首页、导入与编辑 | [studio.js](../src/web/assets/studio.js)、[wizard.js](../src/web/assets/wizard.js)、[chapters.js](../src/web/assets/chapters.js) | `test_web_writing_studio`、`test_web_draft_edit` |
| 回查、长线、暂停和恢复 | [continuation_reading.py](../src/continuation_reading.py)、[continuation.py](../src/continuation.py) | `test_guided_continuation` |
| 起点或设定失效 | [start_point.py](../src/start_point.py)、[auto_pipeline.py](../src/auto_pipeline.py) | `test_start_point`、`test_auto_pipeline`、`test_apply_bootstrap` |
| 规划、追加和手改细纲 | [plot_planner.py](../src/plot_planner.py)、[chapter_plan.py](../src/chapter_plan.py) | `test_plot_planner_append`、`test_plot_planner_edit` |
| 判稿、改写与恢复 | [review_policy.py](../src/review_policy.py)、[write_recovery.py](../src/web/write_recovery.py) | `test_writer_rewrite_loop`、`test_external_review_completion`、`test_web_iter166_recovery` |
| 记忆、关系与伏笔 | [story_memory.py](../src/story_memory.py)、[entity_advance.py](../src/entity_advance.py) | `test_web_draft_edit`、`test_entity_advance`、`test_foreshadowing` |
| 调度、取消与并发 | [jobs.py](../src/web/jobs.py)、[workspace_lock.py](../src/workspace_lock.py)、[book_driver.py](../src/book_driver.py) | `test_web_jobs_dispatch`、`test_jobs_cancel`、`test_book_driver` |
| 模型、时限、用量 | [llm_client.py](../src/llm_client.py)、[cost_estimator.py](../src/cost_estimator.py)、[continuation_usage.py](../src/continuation_usage.py) | `test_llm_client_timeout`、`test_budget_guard`、`test_guided_continuation` |
| 作品隔离与接口 | [workspace_files.py](../src/workspace_files.py)、[server.py](../src/web/server.py)、[routes.py](../src/web/routes.py) | `test_workspace_isolation`、`test_workspace_meta`、`test_mcp_tools` |
| 开发与验收流程 | [check_agent_harness.py](../scripts/check_agent_harness.py)、[verify.sh](../scripts/verify.sh)、[write_acceptance.py](../scripts/write_acceptance.py) | `test_agent_harness` |

例如，修改分歧逻辑时先跑以下命令。涉及写锁、费用、状态恢复时一并查阅[工程经验](ENGINEERING_LESSONS.md)。

```bash
OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1 .venv/bin/python3 -m unittest tests.test_guided_continuation
```
