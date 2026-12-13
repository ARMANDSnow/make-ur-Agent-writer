# 小说主线的演进与设计决策

需要理解设计原因时查阅。当前进度见[交接](AGENT_HANDOFF.md)，代码入口见[架构](ARCHITECTURE.md)，故障处理见[工程经验](ENGINEERING_LESSONS.md)。阶段可重叠，完整证据见[迭代索引](iterations/README.md)。

## 阶段里程碑

| 迭代 | 阶段里程碑 | 形成的长期能力 |
|---|---|---|
| 001-008 | 工程基座与首次真模型闭环 | CLI 可观测性、manifest/report guard、preflight、测试 mock 隔离、provider routing 守门、结构化 debate 投票、JSON repair 与 Reject 草稿完整落盘 |
| 009-019 | 小说多章架构与无人值守 | 风格样例、continuation anchor、lint/polish、实体关系与一致性审核、滚动摘要/关系推进、plot planner、五类 bootstrap、persona、多 workspace、多语言/EPUB、自动 advance 与 resume/retry |
| 020-032 | 算法根修复与本地 Web Beta | 9 阶段 SOP、起点防剧透、planner/writer/reviewer 上下文修复、生产 runner/readiness、Web 工作台与信息架构 |
| 033-050 | Web 日常能力、防剧透与全程可编辑 | 回收站、Insights、向导、分段 AgentWrite、分层 token 预算、起点安全 KB、伏笔 TTL 门禁、读者/角色知识轴、四步工作台、设定/大纲/细纲/正文编辑闭环与通用 HTTP/MCP 集成 |
| 051-079 | 真模型长程驱动、硬化与编辑工具 | premise 扩写、drive-book 长程驱动、深起点重建、分任务超时与续抽、风格卡、预算/数值 fail-closed、路径与错误脱敏、离开守卫、参数与 readiness 单一真源、版本 diff、全文搜索、心跳/watchdog/supervisor 与 workspace 写锁 |
| 080-164 | 文风量化闭环与短剧支线（已拆分） | iter083-087 建立小说文风指纹 v2、漂移检测与红灯单次改写择优；期间同步探索短剧多模态生产链，完整历史见 [`archive/SHORT_DRAMA_HISTORY.md`](archive/SHORT_DRAMA_HISTORY.md) |
| 093-112 | Agent 记忆分层、验收隔离与结构化门禁 | 四层文档体系（iter093 过度压缩 → iter094 再平衡）、LiteLLM 严格离线 mock、synthetic workspace 与 accepted commit 闭包（schema v2）、Implementation/Review Context 与 Knowledge Promotion 门禁 |
| 152-157 | 小说 Web UI/UX Phase A–E 重构 | 浅色中文设计系统、15 个桌面/平板/手机响应式页面、安全动态投影与体检闭环 |
| 165-167 | 权威创作模式与小说主线收敛 | `workspace.json` schema v2 权威 `creation_mode`、失败章受控恢复；完整小说+短剧基线固定到 `codex/short-drama`，main 收敛为 novel-only（schema v3） |
| 168-172 | 小说端到端可靠性、架构重组与退役收口 | HTTP mutation/intent/framing、total 脱敏异常、逐章 freshness、bounded JSONL、冻结定价/预算、保存版本确认与手改记忆恢复、真模型 3 章与恢复闭环、47 命令按域重组、退役残余短剧入口与 Aeloon 专用插件 |
| 173–177 | 自动续写与写作工作台 | 导入后选起点、按窗口整理前情、确认长线、写前处理分歧，首页统一原创与导入，支持对照细纲改稿 |

## 为什么保留这些设计

### 作品来源独立于创作进度

导入完成到选择起点之间，续写作品也没有起点。若各页面根据文件存在与否猜测模式，同一部书就可能显示为原创并走错写入路径。因此用 `workspace.json` 的 `creation_mode` 表示来源，服务端统一给出模式，实际任务入口再检查。旧作品只读推断，GET 不迁移。

### 作者确认长期走向，系统只细化近期章节

一次允许写几章只是本次终点。把终点误当结局会提前收束剧情。分开保存长期走向、作者决定与本批进度，按小窗口规划，出现重大分歧先暂停。已有手工资料的作品仍保留分步工作台，避免自动整理覆盖作者决定。

### 让每一章可以独立追溯

文件存在无法区分被拒稿、只完成内审和通过外审。起点、计划、正文与评审必须对应同一版本，改稿后下游记忆也要重新确认。持久化失败稿、审批记录和进度使恢复有依据，避免一次故障导致整书重跑。

### 请求和费用必须有证据

超时可能发生在服务商已经收到请求之后。因此区分未发送、已确认与提交未知，未知时保留记录、等待对账。离线、真实服务、实际宿主分别验收，以免把合成数据的流程通过误当成长篇质量或费用保证。

### 保留历史并减少默认阅读

曾经将交接从 2216 行压缩到 93 行，丢失了恢复场景，随后重新分层。旧规则又把长期教训带入每个会话。现在默认只读项目入口和交接，按任务查架构与工程经验。日常修改由 Git 记录，重要迭代保留设计、审查和验收。旧八段式记录原样保留，下一次正式立项使用四段式。

主线只维护小说和通用集成。独立领域的历史保存在 [归档](archive/SHORT_DRAMA_HISTORY.md) 和 `codex/short-drama`，不表示当前产品支持这些功能。
