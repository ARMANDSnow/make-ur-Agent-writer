# Short Drama History (Archived)

> 本文件保存 iter080–164 期间短剧与多模态媒体生产链（图片、视频、TTS、时间线、FFmpeg 合成、资产治理、媒体任务 DAG/Worker/Pricing、事件图与归档）的历史里程碑、专属架构决策和工程教训。
>
> `main` 分支已在 iter167 将完整小说+短剧基线固定到 `codex/short-drama` 并收敛为 novel-only，随后在 iter172 退役残余短剧入口与 Aeloon 专用插件。本文件作为只读冷档保留，**不属于新 session 默认必读上下文**；小说主线与跨领域通用教训见 [`../PROJECT_HISTORY.md`](../PROJECT_HISTORY.md)，逐轮原始证据见 [`../iterations/README.md`](../iterations/README.md)。

## Timeline（短剧与多模态阶段）

| 迭代 | 里程碑 | 当时形成的能力 |
|---|---|---|
| 035-037 | 短剧定义与前两站向导 | 短剧 workspace 基础、前两站向导与创作规范 |
| 080-082 | 短剧核心创作闭环 | 分镜 grid、角色表/角色库、AI 绘画骨架、drama reviewer、episode assembly 与复核页 |
| 088-092 | 短剧交付与真实媒体安全入口 | 四导出、Insights、第 2 集、真生图安全下载、五站 job、视频 job、多模态可恢复状态机与受控生图重试 |
| 095 | 短剧多集与整季交付闭环 | 连续 N+1、episode-scoped freshness v2、角色跨集出场、严格 master 与阶段 snapshot、安全确定性季包 |
| 097-101 | 短剧真模型全链审计与阻塞修复 | 一次性授权、provider/账号绑定、严格媒体下载、durable 视频提交账本、crash-window 对账、PNG provenance、跨进程 callback、季角色库与 submitted 纯轮询恢复 |
| 103-104 | 本地 Fake Provider 与 Crash 矩阵 | 图片/视频/callback/五站授权 loopback E2E、集中付费状态与跨进程 `os._exit` crash 矩阵 |
| 105-111 | 创作源→资产→逐镜规格冻结体系 | 冻结单集阵容、strict RenderPlan 与五态 stale、角色/ArtDirection/Scene/PropOrClue 不可变版本与 selected CAS、逐镜图片规格 |
| 113-119 | 逐镜图片/视频候选、尝试与连续性门禁 | content-addressed strict PNG/MP4 候选、首尾帧 lineage、once-only capability attempt 与 crash recovery、真人 SOP 复验、连续性与 compose gate |
| 120-125 | 音频、时间线、FFmpeg 成片与可编辑导出 | Voice Profile、AudioManifest、once-only TTS attempt、TimelineManifest、同源 SRT/ASS、1080×1920/25fps FFmpeg 成片与六轨工程导出 |
| 126-132 | Visual Override、资产治理与生产 Web | 四字段 override 与 stale 矩阵、跨集 used-by 与非破坏停用、ArtDirection 多 Scope 解析、资产治理/候选比较/合成交付 Web |
| 133-139 | 持久媒体任务 DAG、Worker、Backend 与计费指标 | episode-scoped DAG ledger、可信时钟 lease/容量 lane、静态 capability registry 与 frozen binding、owner-guarded execution loop、精确定点 pricing facts 与 lifecycle metrics |
| 140-143 | 来源事件图与公网回调/真视频标定 | typed source event graph、callback-only 公网素材回调与 Quick Tunnel 隔离、provider 素材上传账本、Episode 1 5.042 秒真视频闭环与 20 秒质量样本（create unknown 零重试） |
| 144-151 | 来源适配、Context Cache、生产工作台与可移植归档 | 来源图/RenderPlan 绑定、text-free Context Memory Cache、同源只读 Production Workbench、strict portable archive、多轮体检闭环与真人 SOP 复验 |
| 158-164 | 短剧 Web UI/UX Phase A–D 与视频提交对账 | 11 项导航壳、五站/资产/逐镜/交付全站响应式重构、公开投影脱敏、视频 create 三分状态（not-sent / rejected / unknown）与 append-only CAS 对账链 |
| 167 / 172 | 分支冻结与退役收口 | 完整基线冻结在 `codex/short-drama`（`35c97cc`）；遗留 backlog 记录于 [`../audits/short_drama_health_findings_2026-08.md`](../audits/short_drama_health_findings_2026-08.md)；main 退役剩余入口与 Aeloon 专用插件 |

## Short-Drama & Media Durable Decisions

以下决策属于短剧多模态媒体架构，保留供 `codex/short-drama` 或未来重启媒体能力时参考：

- **通用媒体任务 DAG 与 paid ledger 分层**：通用媒体 task 只编排 identity/dependency/state，不保存或替代 provider task、response、receipt 与 paid attempt evidence。`submission_unknown` 在 generic DAG 无出边并持续占用 dedupe；未来恢复必须走绑定权威 paid evidence 的专用 reconciliation。
- **Worker Ownership 与 Lease Replay**：通用媒体 worker ownership 只使用 workspace lock 内可信时钟；执行态 mutation 与 lost-response replay 必须绑定 current owner/token、task/lease revision 和内容寻址 receipt。过期 lease 不能靠 replay 恢复成功，takeover 必须轮换 token；缺少 owner 证据的 legacy 在途态只能 safe-block reconciliation。
- **静态 Backend Registry 与冻结绑定**：通用 backend registry 只接受代码内显式、deep-frozen、内容寻址声明；provider/model ID 与 fingerprint 必须双向唯一并同时匹配 task。首次 binding 冻结完整 capability/registration；进入 submitting 后不得从 current registry 重解释。C/D/E source capability 必须在转换入口重新验证，TTS synthesis 与 download 恢复语义不得被通用化抹平。
- **Ledger v3 原子持久化与 Provider Execution Bridge**：provider task 与完整 backend binding 在同一 workspace lock/CAS 中原子持久化；legacy provider task 明示 unbound 并等待权威 paid evidence reconciliation。execution bridge 由受审查代码显式注入，外部动作前 heartbeat、动作后 CAS，且不持 workspace lock；generic observation 只留内容寻址 evidence fingerprint，不保存 prompt/URL/path/receipt。
- **媒体 Pricing Facts 与 Lifecycle Metrics**：persisted amount 只接受精确定点微单位，区分 estimate/authorized/reserved/actual/refunded/unknown；unknown 不能归零，多币种不能隐式换汇或跨币种求和。ready/first-claim/terminal 延迟只能来自锁内可信 mutation 与 exact evidence；成功率只以 terminal task 为分母。
- **公网素材回调物理分离与独立写状态机**：Tunnel 只指向 loopback callback-only 端口，成功面仅为 exact 随机 capability GET，token 用后撤销。provider asset upload 与最终 video create 是两个独立外部写边界，各自持久化 ambiguity marker；video create 结果封闭为 `request_not_sent` / `provider_rejected` / `submission_unknown`，历史对账使用独立 append-only receipt chain 且不得修改原始 submission 文件。
- **多模态真链分阶段独立授权与质量样本冻结**：iter143 后的只读对账、单条真 TTS、单镜图片/视频、完整单集、episode 2+/多集为五个依次独立授权阶段；质量标定样本必须同时冻结 sample namespace、目标时长、实际 prompt SHA 与授权 fingerprint。
- **可移植归档与交付包重建**：聚合季包与可移植项目 archive 均从 canonical assembled JSON / strict allowlist 重建并做 member SHA-256 与领域身份交叉绑定，不直接打包原始工作目录；导入只能原子 no-overwrite 创建新 workspace。

## Short-Drama & Media Engineering Lessons

从原 `docs/PROJECT_HISTORY.md` 迁出的短剧/多模态专属教训（保留原始编号便于与旧记录对照）：

- **#7 / #15 媒体安全边界与内容解码**：URL、redirect、DNS/peer IP、MIME/magic、size、hash、原子落盘与重复计费都必须独立守门；媒体魔数不是解码证明，必须经过资源有界的结构/内容解析，成本读取须与 dirty 状态来自同一快照。
- **#17 季库、单次输出与单集 cast 三边界**：共用 schema 上限会让季角色增长与单集上限互相阻塞；Prompt 剩余槽位、merge 后 active cast 和 meta 必须使用同一语义。
- **#21 全季库存与单集消费同源投影**：由共享纯函数冻结单集阵容，reviewer、fingerprint、组装、导出和视频共享同一投影；不能证明阵容的旧数据宁可要求重评，也不回退整季库存。
- **#22 创作真源与 RenderPlan 分层**：`episode_NN.json` 不为媒体实现细节扩 schema；RenderPlan 从 fresh/Approve 快照确定重建，缺创作层 UUID 时无法证明重排对应的重复镜头必须 fail-closed。
- **#23–#27 不可变候选、selected CAS 与逐镜绑定**：新候选不能自动覆盖当前选择，selected mutation 需要双 CAS；单集 manifest 只冻结当集 active selected refs，派生 ref 不能自证来源；逐镜 scene/prop/character 绑定必须显式，零到多个也必须把 `[]` 写出来；`assembled` 只证明本地规格冻结，不等于可提交付费执行。
- **#29–#30 候选恢复与一次调用承诺**：跨镜首尾帧 lineage 绑定 source tail revision 与 target request；capability 与 ordered exact references 在调用前冻结，`started` 先 durable，恢复优先用已提交的 exact candidate 补账。
- **#31–#32 FFmpeg 合成与多文件可编辑导出**：argv-only 计划与私有 staging 防止消费漂移源；容器时长不能替代视频流时长，SRT/QA 从 TimelineManifest 重建复核；ASS 与六轨工程使用显式 completion marker 防止跨文件 partial pair。
- **#33–#35 选择回执、跨集 Used-By 与多 Scope 解析**：lost-response recovery 靠原子提交的 before/after receipt 链；零引用必须来自完整扫描证明而非文件缺席，`disabled` 不破坏历史冻结引用；Episode > Series > Global 解析必须冻结完整 scope/missing-token lineage，区分 clear 与 disabled。
- **#36–#37 媒体安全公开与 Web 交付上限**：浏览器不直接消费 provider MP4，经解码前资源限制与去 metadata 重编码派生物公开；超过重验上限的素材显式 `web_unverified` 并阻断 compose；生成、验证与 Web 下载须使用一致字节上限并在幂等 replay 补偿清理不可达交付。
- **#38–#39 Lease 幂等重放与 Registry 双向身份**：caller-controlled time 会破坏 lease expiry，必须用锁内可信时钟与持久 receipt；Registry 的 provider/model ID 与授权 fingerprint 必须形成双射，通用抽象不能抹平 TTS 的“只重下、不重合成”语义。
- **#40 / #45–#47 事件图、Context Cache 与同源工作台**：event identity 须绑定 workspace/family 与完整有序 membership；辅助 Context Cache 是可丢弃索引而非第二真源，删除零影响、drift 即 stale；工作台由后端 current inspectors 重建，read-only GET 不得创建 lock/holder。
- **#41–#43 公网回调、双外部写状态机与质量样本**：公网精确回读不等于 provider 上传成功；素材上传与 video create 各自独立落盘 ambiguity marker，费用 `null` 不能解释为 0；质量样本需哈希实际 prompt 并隔离 namespace。
- **#51 历史付费状态读侧对账不改写源文件**：为 legacy submission 增加对账时不得顺手重写源文件，用独立 sidecar generation、文件 revision/identity 与 ledger fingerprint 保护 append-only receipt。

## Archived Short-Drama Iteration Index

以下为从 `docs/iterations/README.md` 折叠迁出的纯短剧专属逐轮记录（共 65 轮，原文件仍保留在 `docs/iterations/` 供审计追溯）：

- [Iteration 036 - Drama Infrastructure](../iterations/iteration_036_PLAN.md)
- [Iteration 037 - Drama Wizard Stations 1-2](../iterations/iteration_037_PLAN.md)
- [Iteration 080 - Drama Storyboard Grid](../iterations/iteration_080_drama_storyboard_grid.md)
- [Iteration 081 - Drama Characters + AI Draw](../iterations/iteration_081_drama_characters_ai_draw.md)
- [Iteration 082 - Drama Review + Episodes](../iterations/iteration_082_drama_reviewer_episodes.md)
- [Iteration 088 - Drama Exports + Episode 2](../iterations/iteration_088_drama_exports_insights_episode2.md)
- [Iteration 089 - Real Image + Video API Guards](../iterations/iteration_089_drama_real_image_video_api_guard.md)
- [Iteration 090 - Drama Five-Station Jobs](../iterations/iteration_090_drama_five_station_jobs_smoke.md)
- [Iteration 091 - Real Video E2E](../iterations/iteration_091_drama_real_video_e2e.md)
- [Iteration 092 - Multimodal Smoke Hardening](../iterations/iteration_092_drama_multimodal_smoke_hardening.md)
- [Iteration 095 - 短剧多集与整季交付闭环](../iterations/iteration_095_drama_multiepisode_season_delivery.md)
- [Iteration 097 - 短剧真模型全链审计硬化](../iterations/iteration_097_drama_real_e2e_audit_hardening.md)
- [Iteration 098 - 短剧真模型二次全链审计修复](../iterations/iteration_098_drama_real_e2e_second_audit_fixes.md)
- [Iteration 099 - 短剧真模型第三次全链审计修复](../iterations/iteration_099_drama_real_e2e_third_audit_fixes.md)
- [Iteration 100 - 短剧真模型全链阻塞修复](../iterations/iteration_100_drama_real_e2e_blocker_fixes.md)
- [Iteration 101 - 短剧完整链路残余阻塞修复](../iterations/iteration_101_drama_e2e_residual_blocker_fixes.md)
- [Iteration 103 - 本地 Fake Provider 整链](../iterations/iteration_103_local_fake_provider_e2e.md)
- [Iteration 105 - 短剧单集角色投影一致性](../iterations/iteration_105_drama_episode_character_projection.md)
- [Iteration 106 - 短剧渲染计划与创作陈旧性边界](../iterations/iteration_106_drama_render_plan_stale_boundary.md)
- [Iteration 107 - 短剧角色资产版本与冻结选择](../iterations/iteration_107_drama_character_asset_version_selection.md)
- [Iteration 108 - 短剧美术方向资产版本与 RenderPlan 冻结](../iterations/iteration_108_drama_art_direction_version_render_plan_freeze.md)
- [Iteration 109 - 短剧场景资产版本与逐镜冻结引用](../iterations/iteration_109_drama_scene_asset_version_shot_freeze.md)
- [Iteration 110 - 短剧道具/线索资产版本与逐镜冻结引用](../iterations/iteration_110_drama_prop_clue_asset_version_shot_freeze.md)
- [Iteration 111 - 短剧逐镜图片规格与冻结引用装配](../iterations/iteration_111_drama_shot_image_spec_reference_assembly.md)
- [Iteration 113 - 短剧逐镜图片候选选择与首尾帧绑定](../iterations/iteration_113_drama_shot_image_candidates_first_tail_binding.md)
- [Iteration 114 - 短剧逐镜图片 Provider 能力与可恢复生成尝试](../iterations/iteration_114_drama_shot_image_provider_capability_attempt_recovery.md)
- [Iteration 115 - 短剧逐镜视频计划与冻结首尾帧契约](../iterations/iteration_115_drama_shot_video_plan_frozen_frames.md)
- [Iteration 116 - 短剧逐镜视频候选选择与整集覆盖门禁](../iterations/iteration_116_drama_shot_video_candidates_selection_coverage.md)
- [Iteration 117 - 短剧逐镜视频 Provider 能力与 Once-only Attempt 恢复](../iterations/iteration_117_drama_shot_video_provider_capability_attempt_recovery.md)
- [Iteration 118 - 短剧完整 SOP 真人用户验证与修复](../iterations/iteration_118_drama_full_sop_real_user_validation.md)
- [Iteration 119 - 短剧逐镜视频连续性与合成门禁](../iterations/iteration_119_drama_shot_video_continuity_compose_gate.md)
- [Iteration 120 - 短剧 Voice Profile 与逐句音频计划](../iterations/iteration_120_drama_voice_profile_utterance_plan.md)
- [Iteration 121 - 短剧可恢复 TTS Attempt](../iterations/iteration_121_drama_recoverable_tts_attempt.md)
- [Iteration 122 - 短剧唯一 TimelineManifest 与字幕](../iterations/iteration_122_drama_timeline_manifest_subtitles.md)
- [Iteration 123 - FFmpeg 本地完整成片竖切](../iterations/iteration_123_drama_ffmpeg_local_full_compose.md)
- [Iteration 124 - 短剧桌面端 SOP 与真模型验证](../iterations/iteration_124_drama_desktop_sop_real_provider_validation.md)
- [Iteration 125 - 短剧 ASS 与可编辑工程导出](../iterations/iteration_125_drama_ass_editable_export.md)
- [Iteration 126 - 短剧 Visual Override 与 Stale 依赖矩阵](../iterations/iteration_126_drama_visual_override_stale_matrix.md)
- [Iteration 127 - 短剧资产跨集 Used-By 与停用保护](../iterations/iteration_127_drama_asset_cross_episode_usage_retirement.md)
- [Iteration 128 - 短剧美术方向多 Scope 解析与冻结](../iterations/iteration_128_drama_art_direction_scope_resolution_freeze.md)
- [Iteration 129 - 短剧资产管理 Web 总览与治理](../iterations/iteration_129_drama_asset_management_web_governance.md)
- [Iteration 130 - 短剧逐镜图片候选 Web 比较与选择](../iterations/iteration_130_drama_shot_image_candidate_web_compare_select.md)
- [Iteration 131 - 短剧逐镜视频候选 Web 与连续性门禁](../iterations/iteration_131_drama_shot_video_candidate_web_continuity.md)
- [Iteration 132 - 短剧 Web 合成、QA 与交付](../iterations/iteration_132_drama_web_compose_qa_delivery.md)
- [Iteration 133 - 短剧通用媒体任务 DAG 与持久状态](../iterations/iteration_133_drama_media_task_dag_persistent_state.md)
- [Iteration 134 - 短剧媒体 Worker Lease 与容量 Lane](../iterations/iteration_134_drama_media_worker_lease_capacity.md)
- [Iteration 135 - 短剧媒体 Backend 能力注册与冻结解析](../iterations/iteration_135_drama_media_backend_capability_registry.md)
- [Iteration 136 - 短剧媒体持久 Binding 与 Queue Client](../iterations/iteration_136_drama_media_persistent_binding_queue_client.md)
- [Iteration 137 - 短剧媒体 Owner-Guarded Provider Execution Loop](../iterations/iteration_137_drama_media_owner_guarded_provider_execution_loop.md)
- [Iteration 138 - 短剧媒体 Pricing Facts 与 Insights](../iterations/iteration_138_drama_media_pricing_facts_insights.md)
- [Iteration 139 - 短剧媒体 Durable Lifecycle Metrics 与 Insights](../iterations/iteration_139_drama_media_durable_lifecycle_metrics_insights.md)
- [Iteration 140 - 短剧 Typed Source Event Graph 与来源边界](../iterations/iteration_140_drama_typed_source_event_graph_boundary.md)
- [Iteration 141 - 短剧 Callback-only 公网素材回调与 Episode 1 真视频验证](../iterations/iteration_141_drama_callback_only_quick_tunnel_real_video_validation.md)
- [Iteration 142 - 短剧 Provider 素材契约适配与单次真视频复验](../iterations/iteration_142_drama_video_asset_contract_real_retry.md)
- [Iteration 143 - 短剧真视频 20 秒质量样本](../iterations/iteration_143_drama_video_20s_quality_sample.md)
- [Iteration 145 - 短剧生产来源图适配与 RenderPlan 绑定](../iterations/iteration_145_drama_source_graph_adapter_render_binding.md)
- [Iteration 146 - 短剧可失效 Context Memory Cache](../iterations/iteration_146_drama_context_memory_cache_invalidation.md)
- [Iteration 147 - 短剧同源生产工作台投影](../iterations/iteration_147_drama_production_workbench_projection.md)
- [Iteration 148 - 短剧可移植项目归档与安全导入](../iterations/iteration_148_drama_portable_project_archive.md)
- [Iteration 150 - 短剧完整 SOP 前后端真人验证与修复](../iterations/iteration_150_short_drama_sop_full_validation.md)
- [Iteration 158 - 短剧 Web UIUX Phase A：导航壳、概览与生产工作台重构](../iterations/iteration_158_drama_web_uiux_phase_a_shell_overview_production.md)
- [Iteration 159 - 短剧 Web UIUX Phase B：五站创作台与角色库](../iterations/iteration_159_drama_web_uiux_phase_b_creation_characters.md)
- [Iteration 160 - 短剧 Web UIUX Phase C：资产治理与逐镜媒体候选](../iterations/iteration_160_drama_web_uiux_phase_c_assets_shot_media.md)
- [Iteration 161 - 短剧 Web UIUX Phase D：合成交付、剧集、数据与任务收口](../iterations/iteration_161_drama_web_uiux_phase_d_delivery_episodes_insights_jobs.md)
- [Iteration 163 - 短剧视频提交结果分流与历史 Unknown 对账凭证](../iterations/iteration_163_drama_video_submission_outcome_reconciliation.md)
