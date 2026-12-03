# CLAUDE.md

> 本仓库的工程上下文、进入工作流前必读清单、工程铁律、迭代记录格式与关键路径速查，统一维护在 [AGENTS.md](AGENTS.md)。当前进度只读 [docs/AGENT_HANDOFF.md](docs/AGENT_HANDOFF.md)，架构历史与通用教训见 [docs/PROJECT_HISTORY.md](docs/PROJECT_HISTORY.md)，其余历史按需读取。
>
> Claude Code 原生优先读 `CLAUDE.md`，此处用 `@` import 引入 `AGENTS.md`，确保进入本仓库即加载同一套规则。

@AGENTS.md

---

## 项目级 skill（唯一真源位于 `.agents/skills/`）

本地 `.claude/skills/iter-{start,finish}` 如保留入口，必须为指向 `.agents/skills/` 对应目录的软链接，禁止维护独立副本（由 `scripts/check_agent_harness.py` 校验）：

- `/iter-start <NNN> --title "..." --items "#7,#11"` — 起新一轮：建 8 段 iteration 骨架（含 Implementation/Review Context 与 Knowledge Promotion 占位）并追加索引。
- `/iter-finish <NNN>` — 收尾：聚焦检查 → 多视角只读审查与修复 → implementation commit → 唯一一次 `bash scripts/verify.sh` → 常规只回填当轮记录与就地更新 `AGENT_HANDOFF.md`（SOP 实际变化才改 README；`Knowledge Promotion` 明确选中 history 或阶段里程碑折叠时才改 `PROJECT_HISTORY.md`）。
