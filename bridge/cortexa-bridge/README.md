# cortexa-bridge

A zero-dependency Node.js local bridge that lets the Cortexa Chrome extension use local AI backends (Claude Code CLI, Codex CLI) and API backends (Grok, DeepSeek). It streams model output to the extension and routes browser tool calls from the model back to the extension, either through native function calling or through a bundled MCP server (`mcp-server.mjs`).

## Requirements

- Node.js 20 or newer
- At least one backend:
  - Claude Code CLI (`claude`), installed and logged in
  - Codex CLI (`codex`), installed and logged in
  - `XAI_API_KEY` for Grok
  - `DEEPSEEK_API_KEY` for DeepSeek

## Quick start

```bash
# from this directory
node index.mjs

# or from the repository root
npm run bridge
```

On startup the bridge prints:

```
Bridge URL: http://127.0.0.1:7356
Bridge Token: <token>
Detected backends: claude, codex
```

Paste the URL and token into the Cortexa settings page (Execution backend: Local bridge), test the connection, then load the backend list.

Options: `--port=<PORT>` and `--no-auth` (disables the token check; for short local debugging only, prints a warning).

## Supported backends

| ID | Backend | Ready when | Browser tools via |
| :--- | :--- | :--- | :--- |
| `claude` | Claude Code CLI | `claude --version` succeeds | MCP server (`mcp-server.mjs`) |
| `codex` | Codex CLI | `codex --version` succeeds | MCP server (`mcp-server.mjs`) |
| `grok` | Grok (xAI) | `XAI_API_KEY` (or `GROK_API_KEY`) is set | Native function calling |
| `deepseek` | DeepSeek | `DEEPSEEK_API_KEY` is set | Native function calling |

Backend detection results are cached for 30 seconds.

## Environment variables

| Variable | Purpose | Default |
| :--- | :--- | :--- |
| `CORTEXA_BRIDGE_PORT` | Listen port (always bound to 127.0.0.1) | `7356` |
| `CORTEXA_BRIDGE_TOKEN` | Fixed bridge token (overrides the token file) | generated |
| `CLAUDE_BIN` | Claude Code executable | `claude` (`claude.cmd` on Windows) |
| `CODEX_BIN` | Codex executable | `codex` (`codex.cmd` on Windows) |
| `XAI_BASE_URL` | Grok API base URL | `https://api.x.ai/v1` |
| `DEEPSEEK_BASE_URL` | DeepSeek API base URL | `https://api.deepseek.com/v1` |

The token is stored in `~/.cortexa/bridge-token` (mode 0600) and reused across restarts. Delete the file to rotate it.

## Security

- Listens on `127.0.0.1` only. Requests whose `Host` header is not `127.0.0.1:<port>` or `localhost:<port>` are rejected (DNS rebinding protection).
- Requests carrying an `Origin` header are only accepted from `chrome-extension://` origins; CORS echoes that origin instead of `*`.
- All non-health endpoints require the bridge token (`X-Cortexa-Token`, legacy `X-Mapus-Token`), compared in constant time.
- The master token is never passed to child processes. Each turn gets a random per-turn secret that the MCP server uses (`X-Cortexa-Turn-Secret`) and that stops working when the turn ends.
- CLIs run in `~/.cortexa/workspace`. Claude Code runs with `--strict-mcp-config` and `Bash, Edit, Write, NotebookEdit` disallowed; Codex runs with a read-only sandbox. MCP config files are written to a private temporary directory and removed after the turn.
- On Windows, CLI arguments are quoted for cmd.exe and model ids are validated before spawning.
- Cancelling a turn, closing the HTTP connection or stopping the bridge kills the CLI process tree.

## HTTP protocol (v2)

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| GET | `/v1/health` | none | `{ok, name, version, protocol: 2, authRequired, uptimeMs}` |
| GET | `/v1/tools`, `/v1/catalog` | token | `{ok, tools: [{name, description}]}` |
| GET | `/v1/models` | token | `{ok, current: {provider, model} or null, providers: [{id, name, available, models: [{id, name}]}]}` |
| POST | `/v1/turn` | token | Starts a turn, responds with NDJSON events |
| POST | `/v1/rpc` | token | `{id, ok, result, error}` resolves a pending `tool_request` |
| POST | `/v1/cancel` | token | `{turnId?, sessionId?, conversation?}` aborts matching turns; one id is required |
| POST | `/v1/internal/tool` | turn secret | `{turnId, tool, args}`; used by the MCP server |
| GET | `/v1/internal/tools?turnId=` | turn secret | Tools supplied by the client for this turn (falls back to the built-in list) |

`POST /v1/turn` body:

```json
{
  "sessionId": "optional (alias: conversation)",
  "prompt": "user message",
  "history": [{ "role": "user", "content": "..." }],
  "context": { "url": "https://example.com", "title": "Example" },
  "provider": "claude",
  "model": "claude-sonnet-4-6",
  "tools": [{ "name": "page_text", "description": "...", "parameters": { "type": "object" } }]
}
```

Events (one JSON object per line):

- `{type: "hello", protocol: 2, sessionId, turnId, provider}`
- `{type: "delta", text}` and `{type: "reasoning", text}`
- `{type: "tool_request", id, tool, args}`: run the tool in the browser, then POST the result to `/v1/rpc`. Unanswered requests time out after 60 seconds.
- `{type: "done", answer, usage}`
- `{type: "error", message, code?}`
- `{type: "aborted"}`

Errors that happen before streaming starts (unknown provider, invalid model id, bad token) are returned as JSON `{ok: false, error, code}` with a 4xx status.

## Adding a backend

Create an adapter in `lib/adapters/` that exports `{ id, name, detect(), models(), run(ctx) }` and register it in `lib/registry.mjs`. `run` receives `prompt, history, context, model, tools, sessionId, externalSessionId, turnId, turnSecret, bridgeUrl, emit, callBrowserTool, signal` and resolves to `{answer, usage, externalSessionId?}`.
