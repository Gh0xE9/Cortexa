# cortexa-bridge

Cortexa 通用本地桥接服务与零依赖 MCP Server，统一支持 **Claude Code CLI**、**Codex CLI**、**Grok (xAI)** 以及自定义后端适配器。

## 快速启动

```bash
# 在仓库根目录执行
npm run bridge
# 或直接运行
node bridge/cortexa-bridge/index.mjs --port=7356
```

启动后控制台会打印本地地址（默认 `http://127.0.0.1:7356`）与 Token，粘贴到 Cortexa 设置页 → **执行后端 → 本地桥接 (Bridge)** → 点「测试连接」→「读取后端」即可选择 Claude Code / Codex / Grok。

## 支持的后端

| 后端 ID | 名称 | 就绪条件 | 浏览器操控方式 |
| :--- | :--- | :--- | :--- |
| `claude` | Claude Code CLI | 本机已安装并登录 `claude` | 内置 MCP Server (`mcp-server.mjs`) |
| `codex` | Codex CLI | 本机已安装并登录 `codex` | 内置 MCP Server (`mcp-server.mjs`) |
| `grok` | Grok (xAI) | 设置环境变量 `XAI_API_KEY` | 原生 Function Calling |

## 扩展新后端

在 `lib/adapters/` 下新建一个导出 `{ id, name, detect(), models(), run(ctx) }` 的适配器并在 `lib/registry.mjs` 注册即可。
