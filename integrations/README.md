# 小说 HTTP 客户端与 MCP 工具

`novel_client` 提供异步 HTTP 客户端，`novel_ops` 将创建作品、准备、规划和写作封装为可等待的操作。这两个包只依赖 Python 标准库。`mcp_server` 将操作暴露为 8 个 MCP 工具，支持 stdio 客户端。

## 本地启动

从项目根目录以离线模拟启动小说服务。客户端连接下列本机地址。

```bash
mkdir -p workspaces
OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1 .venv/bin/python3 main.py web --port 8765
```

为 MCP 服务安装可选依赖，并让 MCP 客户端使用以下命令从项目根目录启动子进程：

```bash
.venv/bin/python3 -m pip install -r integrations/requirements.txt
NOVEL_BASE_URL=http://127.0.0.1:8765 .venv/bin/python3 -m integrations.mcp_server.server
```

## 工具与调用路径

| 任务 | MCP 工具 |
|---|---|
| 查找与打开 | `novel_list_books`、`novel_status`、`novel_open_workbench` |
| 创作步骤 | `novel_create`、`novel_prepare`、`novel_plan_outline`、`novel_write_chapters` |
| 按工作台阶段执行 | `novel_auto` |

`novel_auto` 遇到尚未选择的起点会提示作者先处理。Web 的长线确认与重大分歧流程见[架构说明](../docs/ARCHITECTURE.md#跟一次自动续写)。切换到真实模型的服务后，涉及生成的工具可能产生费用。

## 鉴权

服务端设置 `NOVEL_API_TOKEN` 后，程序化客户端也需配置同一变量以访问 `/api/*`。本机浏览器工作台的 JavaScript 不发送 Bearer 请求头，使用浏览器创作时可采用默认的本地回环服务。

## 离线验证

```bash
OPENAI_MODEL=mock DRAGON_RAJA_SKIP_DOTENV=1 .venv/bin/python3 -m unittest tests.test_novel_client tests.test_novel_ops tests.test_mcp_tools
```
