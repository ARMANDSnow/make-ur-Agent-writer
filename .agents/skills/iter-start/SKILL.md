---
name: iter-start
description: 为续（Continuator）的 L2 重要迭代建立四段式计划与索引。仅在正式立项时使用。
---

# 正式立项

遵守 [项目入口](../../../AGENTS.md) 的分级、安全和验证规则。L0/L1 无需此流程。立项只写计划和索引，不提交、不推送。

1. 读交接和 `docs/iterations/README.md` 末尾。已有进行中的同一任务就继续，不能覆盖或并开第二轮。编号为上次正式迭代加一，三位补零，独立于列表序号。按用户目标拟定标题和范围。
2. 在 `docs/iterations/iteration_NNN_slug.md` 建立下列四段。填实前两段，列明验收方法和关键风险。复杂任务可选编号。仅引用已确认的 Git 跟踪普通文件，禁止私有路径、越界和软链接。历史记录保留原格式。

```markdown
# Iteration NNN - 标题

## 目标与范围
<用户目标、待解决的问题、明确排除项>

## 方案与验收标准
<关键设计、预期行为、测试方法、审查重点与验证边界>

## 实施与审查
待实施

## 验收与遗留问题
待验收
```

3. 在索引末尾追加一行，列表序号连续，文件名与链接完全一致。

```markdown
序号. [Iteration NNN - 标题](./iteration_NNN_slug.md)
```

4. 运行 `.venv/bin/python3 scripts/check_agent_harness.py`，确认上次正式迭代与本次 active 编号。报告计划和文件位置。实现后用 iter-finish 收官。
