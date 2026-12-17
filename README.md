<div align="center">

<img src="extension/icons/icon128.png" alt="Cortexa" width="72" height="72" />

# Cortexa

**Local-First AI Browser Agent Workspace in Your Chrome Side Panel**

Read any webpage, extract structured tables, click elements, fill forms, switch tabs, inspect network/console logs, and automate multi-step web workflows — using your own local models, cloud APIs, or local CLI agents.

**English** | [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.0.3-111827?style=flat-square)](https://github.com/Gh0xE9/Cortexa/releases)
[![Chrome](https://img.shields.io/badge/Chrome-%E2%89%A5%20120-2563EB?style=flat-square)](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
[![Manifest](https://img.shields.io/badge/Manifest-V3-059669?style=flat-square)](extension/manifest.json)
[![License](https://img.shields.io/badge/License-MIT-4F46E5?style=flat-square)](LICENSE)

</div>

---

<p align="center">
  <img src="docs/screenshots/hero-workspace.jpg" alt="Cortexa Side Panel Workspace" width="100%" />
</p>

## Why Cortexa

- **Works Across Every Website**: Lives persistently in Chrome's native side panel. Switch tabs freely without losing conversation state or locking into a single domain.
- **Full Browser Automation**: Powered by Chrome DevTools Protocol (`chrome.debugger`) and page helpers — inspect DOM trees, read lazy-loaded content and APIs, click, type, press shortcuts, scroll, upload files, capture screenshots, and manage tabs.
- **Multi-Model Per Provider**: Configure multiple models under one provider (e.g. `deepseek-chat` + `deepseek-reasoner`, or `gpt-4o` + `o3-mini`) and switch between them directly from the side panel without re-entering API URLs or keys.
- **Unified Local Bridge (`cortexa-bridge`)**: Zero-dependency Node.js bridge with built-in MCP server that connects Cortexa to **Claude Code CLI**, **Codex CLI**, **Grok (xAI)**, and **DeepSeek** — includes a one-click auto-setup prompt so your local agent can install and register the bridge for you.
- **Message Queue & Instant Cut-In**: Keep typing while Cortexa is executing. Press `Enter` to queue follow-up instructions, or `Ctrl+Enter` / `Cmd+Enter` to interrupt and run a new instruction immediately.
- **3-Tier Action Permissions**: Switch anytime between **Request Review** (confirm risky operations), **Auto** (confirm only uploads or sensitive cookies), and **Turbo** (full auto-approval for fast workflows).
- **100% Local & Private**: Every API key, model profile, bridge token, and conversation thread stays strictly in your browser's local storage. No developer backend, no tracking, and no telemetry.

---

## Live Showcase

### Read Any Page & Extract Clean Insights
Cortexa inspects live DOM structure, lazy-loaded content, and network endpoints to turn noisy pages into clean summaries and Markdown tables.

<p align="center">
  <img src="docs/screenshots/feature-live-agent.jpg" alt="Live Page Extraction in Cortexa" width="100%" />
</p>

### Multi-Model Providers, Step Budgets & Local Bridge
Manage local Ollama / LM Studio / vLLM endpoints, cloud APIs, autonomous step budgets (`Light / Standard / Deep / Extended`), and your unified local bridge in one live-synced settings workspace.

<p align="center">
  <img src="docs/screenshots/feature-multi-model.jpg" alt="Cortexa Multi-Model Settings" width="100%" />
</p>

---

## Real-World Use Cases

| Scenario | Example Prompt |
| --- | --- |
| **Research & Comparison** | `Extract the top 5 repositories on this page into a Markdown table with language, stars today, and a one-line summary, then click into #1 and summarize its README.` |
| **Dynamic / Lazy-Loaded Pages** | `Summarize the key points of this article and list all cited sources.` |
| **Form Filling & QA** | `Fill in this registration form with test data, check all validation messages, and stop before submitting so I can review.` |
| **Multi-Tab Synthesis** | `Compare the pricing tables across my open tabs and output a side-by-side feature matrix.` |
| **Frontend & API Debugging** | `Inspect console errors and failed network requests on this page, then explain the root cause.` |

---

## Quick Start

### Option 1: Install from GitHub Releases (Recommended)
1. Download `cortexa-0.0.3.zip` from [GitHub Releases](https://github.com/Gh0xE9/Cortexa/releases) and unzip it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the extracted folder.
4. Click the **Cortexa** icon in Chrome's toolbar to open the side panel, click the gear icon to add your model or local bridge, and start automating.

### Option 2: Build from Source
Requirements: Node.js 20+

```bash
git clone https://github.com/Gh0xE9/Cortexa.git
cd Cortexa
npm install
npm run build:ui
npm test
```

Load the `extension/` folder via **Load unpacked** in `chrome://extensions`.

To generate release archives (`release/cortexa-<version>.zip` and `release/cortexa-bridge-<version>.zip`):

```bash
npm run pack:min
```

---

## Supported Models & Local Bridge

### Built-In Providers (OpenAI-Compatible)
- **Local**: Ollama, LM Studio, vLLM, or any local OpenAI-compatible server
- **Cloud**: OpenAI, DeepSeek, Grok (xAI), Kimi (Moonshot), Zhipu GLM, Qwen, or any custom endpoint

### Unified Local Bridge (`cortexa-bridge`)
Connect Cortexa to your existing local AI CLI tools with zero npm dependencies:
- **Claude Code CLI**
- **Codex CLI**
- **Grok (xAI)** via `XAI_API_KEY`
- **DeepSeek** via `DEEPSEEK_API_KEY`

Open **Settings -> Models & Endpoints -> Local Bridge**, download `cortexa-bridge-0.0.3.zip` (or copy the built-in **Auto-Setup Prompt** directly into Claude Code / Codex / Cursor), and paste the printed Bridge URL and Token back into Cortexa.

Or run it manually from source:

```bash
npm run bridge
```

---

## Action Permissions & Safety

Cortexa gives you direct control over browser tool approvals from both the composer bar and Settings:

| Mode | Behavior |
| --- | --- |
| **Request Review** | Prompts for confirmation before executing page scripts, uploading files, making cross-origin/non-GET requests, reading/writing cookies, or closing tabs. |
| **Auto** | Automatically runs routine scripts, HTTP requests, and tab management; asks only for local file uploads, sensitive cookie values, or loopback/private network HTTP probes. |
| **Turbo** | Auto-approves all browser actions without confirmation popups for uninterrupted workflows. |

Read the full [Privacy Policy](PRIVACY.md).

---

## License

[MIT](LICENSE)
