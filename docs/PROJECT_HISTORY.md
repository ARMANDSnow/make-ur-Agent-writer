# Project History

> 经过筛选的小说主线里程碑、架构决策与长期工程教训。它与 [`AGENT_HANDOFF.md`](AGENT_HANDOFF.md) 一起作为新 session 默认必读记忆：handoff 回答“现在是什么状态、下一步做什么”，本文件回答“为什么形成现在的做法”。
>
> 逐轮改动文件与完整验收证据按需查阅 [`iterations/README.md`](iterations/README.md)；已拆分/退役的短剧与多模态媒体历史已完整迁入冷档 [`archive/SHORT_DRAMA_HISTORY.md`](archive/SHORT_DRAMA_HISTORY.md)。

## Timeline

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

> 提示：本表按阶段里程碑维护，不逐轮追加行；逐轮索引与具体改动文件见 [`iterations/README.md`](iterations/README.md)。

## Durable Decisions

### 1. Mock first 与物理离线验证

- 单测与 `scripts/verify.sh` 永远强制 mock，在 import 前物理短路 `.env`，不得泄漏到真实 provider。
- mock 边界覆盖 LiteLLM 首次导入本地 cost map、跳过代理探测与冷缓存 tokenizer；unittest discovery 触发网络或真实调用属于严重回归。
- 可选知识源（style examples、global facts、entity graph、continuation anchor）缺失时，裸仓库工程验证必须 graceful degrade。
- mock 只能证明编排和守门，不能外推为真模型质量、费用或时延。

### 2. Fail closed at paid and irreversible boundaries

- 模型/provider、预算、超时、workspace、creation_mode、fingerprint 与 artifact path 在调用或写盘前强校验。
- JSON/schema 失败不能静默 Approve；必要时在本地边界做确定性修复，否则显式 Abstain/blocked。
- 付费请求必须区分“已确认”“明确拒稿/未发送”与 `submission_unknown`：只要提交状态未知，恢复流程绝不自动重提，只能等待无提交对账或重新授权。
- 付费失败恢复是新的受控提交，不是通用 force：必须绑定同章同原因 durable terminal、当前 creation_mode、strict plan 与完整上游 freshness、状态指纹和 ledger claim，并在写锁内复核当前 job ownership。
- 真实模型调用前须基于显式本地定价保守预留最坏费用；日志或计费 sink 降级时保留本次成功结果，但阻断下一次付费请求与 settlement。

### 3. Keep state auditable

- 每轮 iteration 固定 8 段结构、唯一 Acceptance ID 闭合、Implementation/Review Context 与 Knowledge Promotion 人工门禁；`must_read` 与晋升目标必须是 Git-tracked 普通文件。
- LLM 调用、writer meta、review、driver state、style drift 只记录排障所需的有界脱敏数据；公开错误与 job 投影不得暴露凭据、完整 prompt、签名 URL 或 provider raw。
- 草稿、失败稿、外审完成凭证与恢复状态完整落盘；完成态不得靠文件是否存在猜测。

### 4. Keep novel creation mode server-authoritative

- 小说来源模式持久化为 `workspace.json` schema v2 `creation_mode`，由服务端向 overview、workbench、readiness 与 runner 同源投影并在任务创建前守门；不得从“当前是否存在续写起点”反推模式。
- legacy 缺 metadata 工作区只允许 no-follow、regular-file 只读安全推断（正规 `seed.txt` 且无 `upload.txt` 才视为原创，其余保守续写）；GET 不迁移、不改盘，损坏或未知 metadata 必须 fail-closed。

### 5. Keep product branches and legacy data fail-closed

- main 仅维护小说创作、续写及其独立 Web/HTTP/通用 MCP；历史短剧基线保存在 `codex/short-drama`，历史审计文档保留追溯但不代表 main 可运行能力。
- 显式非小说或未知类型工作区在 CLI、书架、后台任务、导入与回收站统一 fail-closed，公开投影与“不存在”保持一致；破坏性操作使用锁、nofollow parent fd、inode 二次匹配与 dir-fd 操作。
- novel-only 静态检查覆盖 generic media/production 标识，而不只匹配字面量。

### 6. Separate current truth from history & Review before full validation

- `AGENTS.md` 存长期铁律，`AGENT_HANDOFF.md` 存当前快照与工作记忆，本文件存架构原因与通用教训，`README.md` 存用户上手与 9 阶段 SOP，`iterations/` 存逐轮证据。
- 常规迭代收官只维护当轮 iteration 与 handoff；仅当 9 阶段 SOP 实际变化时更新 README，仅当 `Knowledge Promotion` 明确选中本文件或阶段里程碑折叠时才更新本文件；三份默认必读文件总字节保持在 35 KB 日常目标 / 40 KB 硬上限内。
- 收官固定顺序：聚焦测试与静态检查 → 多视角只读审查与修复回归 → implementation commit → 唯一一次 `bash scripts/verify.sh` → docs-only 收官提交；若经验晋升修改了非 docs-only 权威文件（如 skills 或 checker），必须在 implementation commit 前落地以覆盖进唯一验收。

## Engineering Lessons

以下只保留持续影响小说主线工程决策的教训（已退役短剧/视频/TTS 专属教训见 [`archive/SHORT_DRAMA_HISTORY.md`](archive/SHORT_DRAMA_HISTORY.md)）：

1. **配置语义必须直观且硬校验**：早期 `rewrite_max` 名实不符引发运行时事故，改为 `max_review_attempts` 并移除歧义兼容分支；多章默认额度也不应锁死最大可调上限。
2. **Prompt 约束不能替代本地 normalization**：真模型会返回空 ballot、缺字段 review、布尔冒充整数、NaN/Infinity、近似 JSON 或截断；可靠路径必须依赖本地 schema、repair、retry 与 fail-closed fallback。
3. **测试隔离与离线 mock 必须审计传递依赖**：只在测试入口设 mock 仍可能被直接 discovery 绕过；同时须在首次导入前固定 LiteLLM 本地 cost map、跳过代理探测、隔离 `.env` 并防止 tokenizer 冷下载。
4. **起点安全是数据摄入问题**：仅靠 prompt 提醒“不要剧透”无效，需要 start-aware 提取、起点安全知识视图、指纹与物理过滤；同时明确模型预训练记忆只能缓解、无法绝对消除。
5. **同一处置语义只能有一个真源**：readiness、runner、Web 卡片、CLI 参数与 resume 曾因平行判断漂移；分类、参数校验与错误目录必须下沉为共享纯函数或 schema，写手与评审也应拿到一致的当前计划范围。
6. **长流程必须可恢复而非只会重跑**：预算账本、step timeout、snapshot、heartbeat、supervisor、workspace 写锁与幂等 resume 缺一不可；单步与流式请求均须支持取消检查点。
7. **Mock fixture 不能总为空**：graceful degrade 会让关系、预算、resume 等关键闸门在空数据下零覆盖；测试需提供最小非空 fixture。
8. **文档中的“当前”最容易过期，记忆压缩也需防止矫枉过正**：iter093 将 2216 行 handoff 压到 93 行导致事故模式与恢复知识丢失（iter094 再平衡），但放任逐轮索引与验收摘要堆进默认文档又会使其胀回 80+ KB。合理做法是“唯一真源 + 冷热分层 + 体积硬上限”。
9. **昂贵验收应在审查修复之后，并绑定干净的被验收实体**：先跑聚焦检查与只读审查再跑唯一 `verify.sh` 更省时；canonical 验收须使用临时 synthetic workspace，用 HEAD/tree/cleanliness 绑定 implementation commit。
10. **本地 E2E 与进程崩溃测试不能靠假阳性蒙混**：本地 E2E 须验证真实生产路由/adapter 并重读 durable state；crash 测试需用 `os._exit` 跨进程重读状态，避免 `KeyboardInterrupt` 或同进程 mock 掩盖问题。
11. **工作流 Markdown 也是 fail-closed 接口**：harness checker 必须按真实 Markdown 语义跳过 fenced code 块、拒绝路径穿越/symlink/私有根/未跟踪必读文件，并在新 active 轮出现后继续复核前轮 accepted 闭包。
12. **付费“已确认”“未发送”与 `submission_unknown` 必须严格分流**：请求前落盘 ambiguity marker 防止崩溃漏账；只有 transport 明确证明未发送才释放机会，`submission_unknown` 永不自动重提。付费前门禁必须与请求处在同一锁域以消除 Web 编辑 TOCTOU。
13. **付费真链的预算必须在请求前可证明**：未知模型定价不能靠便宜 fallback 宣称上限；需显式家族定价、prompt bytes + max output 保守预留、每阶段与链级 monotonic deadline 同时成立（即使 provider 忽略输出上限，也须在记账与结论中显式标注）。
14. **周期体检必须维护 finding 去重闭包**：跨多份报告的问题应归一到代码/测试按当前 HEAD 重放；多文件聚合不能只靠单文件上限，还需总字节/累计预算与实际 bytes 身份复核。
15. **身份复核与测试清理都必须覆盖实际写入窗口**：workspace 守门须在持久写前复核并兼容部分初始化目录；test worker 须 cooperative cancel 并 join 完成后再恢复全局状态或清理临时目录。
16. **界面规范不发明后端能力，用户语言不泄漏实现词汇**：按钮绑定真实接口与失败恢复，无写入契约则隐藏；内部枚举、模型、provider、job 字段留在映射层，界面统一为直白中文，且视觉规范落在声明的响应式断点内。
17. **公共列表投影与配置安全边界**：不能凭目录名猜测 workspace 类型，须从已验证 root fd 逐级 no-follow 有界读取；设置页 secret 即使掩码也仍泄片段，普通投影只返回 `configured` 布尔值。
18. **创作来源不反推，dirty 与 active-job 是有序导航守门**：同 workspace 切页只处理未保存 dirty，真正离开/切书才在 dirty 解决后提示 active job；hydration 或任务状态未知时禁用 mutation，lost/404/坏状态停止轮询且零重提。
19. **HTTP mutation 守门须由完整 policy 驱动**，新增 POST/PUT 未登记即 fail-closed；重复或异常 `Content-Length`、`Transfer-Encoding`、Origin/Fetch-Site、auth 与 route intent 在读取 body 和执行 handler 前拒绝；有付费副作用的诊断接口不得伪装成 GET。
20. **脱敏异常须为 total projection，有界日志读取须绑定 bytes 与 pathname**：未知 provider 异常的 `__str__`/property/metaclass 都可能再抛错，脱敏投影必须防御 hostile shape；日志读取须结合 dir-fd、`O_NOFOLLOW`、regular-file、读前后 pathname 一致性，以及 strip 前原始行长、累计字节、JSON 深度与 dict-only 上限，任一失败降级为空。
21. **多章完成态、阶段证据与手改记忆恢复**：多章完成态须从当前起点与权威 chapter plan 逐章证明全集合 current，不能以最新单章代表全体；同 hash 内审不等于外审完成，完成凭证只在完整外审结束后写入；手改正文须先失效当前及后续章记忆并在复审后按当前正文摘录恢复，旧关系推进保留为失效历史。
22. **确认绑定版本，目录身份、日志压缩与计费停止不看表象**：保存响应只确认实际提交的字段值与 DOM/读取版本；合集同名章不等于重复目录；日志压缩保留创建顺序、latest 状态与 append 摘要并复核当前 pathname；缺 usage 或日志 sink 失败在 Web 与无 scope CLI 一致触发下一请求阻断；滚动规划按全书进度补齐下一窗口并保留远期计划，伏笔回收绑定当前正文、计划与审核证据。
23. **命令注册分层与入口复验**：新增命令先解析参数，在选定作品及校验其类型之前加载运行配置，最后载入执行服务；HTTP 与后台任务共享模式规则但各自在实际入口复验，付费抽取前严格校验素材、缓存与行区间。
