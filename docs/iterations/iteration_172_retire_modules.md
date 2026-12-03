# Iteration 172 - 退役短剧入口与 Aeloon 专用集成

## Context

用户决定停止两项功能。清理前已将 iter171 推送至 GitHub main 并核对远端提交 `078e82e`。

## Plan

### Implementation Context
- `must_read`: `src/web/templates.py`, `src/web/workspace_meta.py`, `scripts/check_novel_only_boundary.py`, `integrations/mcp_server/server.py`, `integrations/README.md`
- `expected_changes`: `src/web/templates.py`, `src/web/workspace_meta.py`, `scripts/check_novel_only_boundary.py`, `integrations/README.md`, `scripts/check_agent_harness.py`, `tests/test_iter167_novel_only_split.py`, `AGENTS.md`
- `do_not_touch`: 本地小说原文与衍生数据、旧作品、外部宿主机安装、凭据及归档分支。

移除专用插件、自动启动、安装同步脚本、专用测试与现行文档。首页和书架直接提供小说创作。对任意显式非小说类型仅检查元数据并隐藏，缺元数据的历史小说继续兼容。保留通用 MCP、HTTP 客户端和独立小说工作流。

## Acceptance

### Review Context
- `correctness_behavior`: 小说 CLI、Web 和通用 MCP 入口仍可用，移除模块的现行安装、导航和执行入口已清理。
- `security_boundary`: 非小说作品的列表、直达、任务、导入与回收站都拒绝访问，过程不处理旧用户数据。
- `extra_risk_view`: 首页和书架保留有效导航，服务启动与 Bearer 认证独立于已移除插件。

- A172-01：两项退役功能在活动代码、产品页面和当前部署说明中消失。
- A172-02：用合成工作区验证旧类型隔离、历史小说兼容及保留的 MCP/HTTP 操作。
- A172-03：独立审查后在实现提交执行标准离线验收。
- A172-04：在第二次推送后核对 GitHub main 与本地收官提交。

## Implementation Notes

- 首页、书架和安装文档移除旧入口，删除 Aeloon 原生适配器、后台自动启动器与同步脚本。共享 HTTP 客户端、八项 MCP 工具和 Bearer 验证继续服务小说客户端。
- correctness 与 Web 审查发现本地忽略的启动配置残留。保留两个 Web 配置，移除专用项。186 个对应源文件已缺失的字节码移入系统临时备份，这两项不进入 Git。
- boundary 审查发现根目录 CLI 与导入源缺少类型门禁。现统一检查具名和旧根目录声明，对不支持的工作区在枚举业务文件前拒绝。保留无元数据旧小说与无效名称的退出码。书架重新验证缓存对象的类型。
- 保留历史迭代与审计记录。外部宿主及 Git 历史分支独立于本仓库当前发行内容。

## Acceptance Result

- A172-01 通过。发行文件边界检查通过，产品页和当前安装说明已移除退役入口。三路只读审查分别覆盖正确性、安全与 Web/集成，发现项已修复并通过聚焦回归。
- A172-02 通过（`local-e2e`）。真实回环 HTTP 的首页、书架和向导均返回 200，退役 API 与隐藏作品直达返回 404。独立 MCP 注册八项工具，其中列出作品经实际 HTTP 返回合成小说，未列出旧类型。未运行第三方宿主或其 stdio 客户端。
- A172-03 通过。实现 `57c7f40520858c7a07dbc5647b7ab1e81f5783f2` 上运行一次标准验收，1999 tests / 15 steps / 85 秒，schema v3 / `canonical-novel-mock-offline` / `mock-functional`，run `d7d30d64415d4cd7aa76b3fcad26af80`，`tracked_scope_clean=true`。本轮仅使用 mock。
- A172-04 分两次正常推送。第一轮与 GitHub 核对为 `078e82e`。本收官提交为第二轮推送目标，推送后的实际 SHA 通过 `git ls-remote origin refs/heads/main` 核对并记录在交付回执。

### Knowledge Promotion
- `decision`: `promoted`
- `destination`: `AGENTS.md`, `docs/PROJECT_HISTORY.md`
- `reason`: main 持续只维护小说和独立通用接口。退役模块的旧用户数据须保持隔离。

## 文件变更汇总

| 文件 | 改动 |
|---|---|
| integrations、src/web、scripts、tests、产品文档 | 退役适配器、界面入口及专属工作流，保留小说边界 |

## 不在本轮范围

外部仓库与安装目录、旧作品清理、历史分支和提交改写。

## Notes

两次推送均为当前仓库 main 的正常快进更新。
