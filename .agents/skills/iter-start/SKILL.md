---
name: iter-start
description: 起一轮新迭代（Dragon Raja AI Continuer 项目）。建立 iteration_NNN_slug.md 的 8 段骨架并预填 Context/Plan、追加 iteration 索引、提醒收官同步边界、输出 commit msg 草稿。当用户说“起 iter NNN / 开始新一轮迭代 / iter-start”时使用。
---

# iter-start — 起一轮新迭代

本文件是项目 `iter-start` workflow 的唯一真源，随仓库同步；不得在用户级目录或 `.claude/skills/` 维护独立副本（本地 `.claude/skills/iter-start` 如保留入口，必须为指向本目录的软链接）。
本 skill 只建立 iteration 文档与索引，不跑真模型、不碰 `.env`、`data/`、`outputs/`、`logs/` 或 `小说txt/`，也不要 commit、不要 push。

## 入参

```text
/iter-start <NNN> --title "<本轮标题>" --items "#7,#11,#14"
```

- `<NNN>`：三位迭代编号。若未提供，从 `docs/iterations/README.md` 最后一条 canonical index 取得编号并加一。
- `--title`：本轮主题，用于标题与 slug。
- `--items`：可选的 bug/任务编号，用于预填 Plan。
- 关键信息缺失且无法从用户当前指令、handoff 或索引推出时再向用户确认，不自行扩张范围。

## 步骤

### 1. 确定文件名

从标题生成小写下划线 slug；中文可保留，去除不适合文件名的标点。文件名固定为：

```text
docs/iterations/iteration_NNN_<slug>.md
```

### 2. 建立固定 8 段骨架

一级标题后必须依次包含且只包含以下 8 个二级段落：

```markdown
# Iteration NNN - <标题>

## Context
<为什么做本轮；引用当前缺口与用户目标。>

## Plan

### Implementation Context
- `must_read`: `<本轮除默认入口外必须阅读的现有仓库文件；反引号路径、逗号分隔>`
- `expected_changes`: `<预计修改或新建的仓库文件；反引号路径、逗号分隔>`
- `do_not_touch`: `<本轮特有禁区；不替代 AGENTS.md>`

<逐项写预期行为和改动范围。>

## Acceptance

### Review Context
- `correctness_behavior`: <行为、兼容性、测试与证据的审查重点>
- `security_boundary`: <输入、路径、隐私与失败边界的审查重点>
- `extra_risk_view`: `none` 或 <本轮额外风险视角与重点>

<使用 A<NNN>-01 形式的唯一 Acceptance ID，写聚焦检查、审查要求、验收等级，以及最终 bash scripts/verify.sh 的判据。>

## Implementation Notes
<实施中的选择、踩坑和范围变化。>

## Acceptance Result
<iter-finish 回填测试数、acceptance 结果、审查结论与未修风险。>

### Knowledge Promotion
- `decision`: `<iter-finish 回填：none|promoted>`
- `destination`: `<iter-finish 回填：none|既有长期权威文档>`
- `reason`: `<iter-finish 回填人工判断>`

## 文件变更汇总
<表格：| 文件 | 改动 |。>

## 不在本轮范围
<明确顺延项。>

## Notes
<其它长期有价值的信息。>
```

三个 H3 不增加新的状态真源：

- `must_read` 只列除 `AGENTS.md`、handoff、history 等默认入口外，本轮实施必须读取的现有 Git tracked 普通文件；文件必须存在，且路径链不得含 symlink，避免把用户未跟踪或私有文件路由给 agent。
- `expected_changes` 是预期变更面和审查路由提示，不是 Git 硬白名单；允许列计划新建的文件。实施中出现合理范围变化时写入 `Implementation Notes`，不回写已批准的 Plan 承诺。
- `must_read` 与 `expected_changes` 只用逗号分隔的反引号 canonical POSIX 仓库相对路径；禁止绝对/Windows 路径、`..`、symlink、`.env*`、`.git/`、`.venv/`、`data/`、`outputs/`、`logs/`、`workspaces/`、`小说txt/`，保护根按大小写不敏感比较。`do_not_touch` 可以并应当显式写出本轮相关的保护边界。
- `correctness_behavior` 与 `security_boundary` 必须具体到本轮行为和失败边界，不能只写视角名称。
- `extra_risk_view` 默认写 `` `none` ``；涉及 Web、runner、多 workspace、媒体、计费或真模型入口时，必须写出额外专项视角及重点。
- active iteration 的 `Knowledge Promotion` 先保持三项占位；由 `iter-finish` 在审查 findings 稳定后、implementation commit 前人工填写，使非 docs-only 晋升规则能进入唯一验收，不自动生成长期文档。

### 3. 更新 iteration 索引

向 `docs/iterations/README.md` 的 `## Index` 末尾追加一条 canonical entry。列表序号在上一条基础上加一；列表序号与 iter 编号不是同一概念。

```markdown
<列表序号>. [Iteration NNN - <标题>](./iteration_NNN_<slug>.md)
```

### 4. 做结构检查

运行：

```bash
.venv/bin/python3 scripts/check_agent_harness.py
```

确认索引链接存在、编号一致、最新 iteration 为固定 8 段。不得为了通过检查改写旧 iteration 历史。

Acceptance 中每项可验证承诺使用唯一 `A<NNN>-<两位序号>`；收官时 Acceptance Result 必须逐项引用闭合。验收等级只能使用 `safe-blocked`、`mock-functional`、`local-e2e`、`provider-validated`。

### 5. 提醒收官同步边界

常规收官只维护当轮 iteration 记录与 `docs/AGENT_HANDOFF.md`：`README.md` 通过固定链接指向 handoff，不逐轮更新 iter 编号或复制测试数，仅在 9 阶段 SOP 或产品能力实际变化时更新；`docs/PROJECT_HISTORY.md` 仅在 `Knowledge Promotion` 明确选中它或确有阶段里程碑折叠时才更新。

## 输出

- 报告新建文件和索引行。
- 给出 `docs(iterNNN): 迭代计划 NNN 立项（<标题>）` commit message 草稿。
- 提醒实施完成后使用 `iter-finish`。
- 不自动 commit，不 push。
