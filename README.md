<div align="center">

<img src="extension/icons/icon128.png" alt="Cortexa" width="76" height="76" />

# Cortexa

**The Local-First AI Browser Agent You Can Actually Watch**

Read any webpage, pick exact elements with a built-in DevTools inspector, watch every move through a steady macOS-style virtual cursor, and automate multi-step web workflows directly from Chrome's native side panel — powered by your own local models, cloud APIs, or local CLI agents.

**English** | [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.0.3-4F5BD5?style=flat-square)](https://github.com/Gh0xE9/Cortexa/releases)
[![Chrome](https://img.shields.io/badge/Chrome-%E2%89%A5%20120-0EA5E9?style=flat-square)](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
[![Manifest](https://img.shields.io/badge/Manifest-V3-10B981?style=flat-square)](extension/manifest.json)
[![License](https://img.shields.io/badge/License-MIT-111827?style=flat-square)](LICENSE)

</div>

<p align="center">
  <img src="docs/screenshots/hero-workspace.jpg" alt="Cortexa v0.0.3 — AI Browser Agent You Can Watch" width="100%" />
</p>

---

## What's New in v0.0.3

- **Steady macOS-Style Virtual Cursor**: Appears the moment a conversation starts and stays visible throughout the entire run — no jitter or random drift. Shows live frosted-glass status pills (`Thinking…`, `Inspecting DOM`, `Clicking…`, `Typing…`, `Scrolling…`, `Responding…`), press & ripple click feedback, target focus rings, automatic re-attachment after page navigation, and automatic hide/restore around screenshots.
- **Built-In DevTools (F12) Element Picker**: Click **Pick** right inside the composer bar to inspect any element on the page with authentic Chrome DevTools box-model highlighting (**Content / Padding / Border / Margin**), dashed purple **Flex / Grid** container and item outlines, alignment guides, and an adaptive light/dark dimension tooltip. Supports same-origin `iframe`s; press `Esc` or right-click to cancel.
- **Structured Element Context**: Picked elements attach as compact chips in the composer and message cards (with queue, cut-in, retry, and session persistence support), automatically supplying the tag, unique CSS selector, text, attributes, coordinates/size, page URL, and trimmed HTML snippet to both built-in models and `cortexa-bridge`.

---

## Product Showcase

### Point. Pick. Command.
Stop describing buttons in vague prose. Select any node visually with the F12-style box-model inspector and drop it straight into your prompt.

<p align="center">
  <img src="docs/screenshots/feature-element-picker.jpg" alt="Cortexa DevTools F12 Element Picker" width="100%" />
</p>

### See Every Move in Real Time
Always know what the agent is doing on your page. The virtual cursor lives in an isolated Shadow DOM overlay (never polluting page styles or DOM reads) and tracks every step from initial reasoning to the final reply.

<p align="center">
  <img src="docs/screenshots/feature-virtual-cursor.jpg" alt="Cortexa macOS-Style Virtual Cursor" width="100%" />
</p>

### Any Model. 100% Local Control.
Configure multiple models per provider, switch seamlessly from the composer bar, connect local CLI agents through a zero-dependency bridge with built-in MCP, and lock down risky actions with 3-tier approvals.

<p align="center">
  <img src="docs/screenshots/feature-multi-model.jpg" alt="Cortexa Multi-Model Providers and Action Permissions" width="100%" />
</p>

---

## Core Capabilities

| Capability | Description |
| --- | --- |
| **Persistent Side Panel** | Lives inside Chrome's native side panel. Switch tabs freely without losing context or locking into a single site. |
| **Full CDP Automation** | Powered by Chrome DevTools Protocol (`chrome.debugger`) and isolated page helpers — DOM snapshots, lazy-loaded content, network/console logs, real clicks, typing, shortcuts, scrolling, file uploads, screenshots, and tab management. |
| **F12 Element Picker** | Visual DevTools box-model selector with Flex/Grid outlines and structured context injection. |
| **Live Virtual Cursor** | Crisp macOS-style pointer with live status pills, click ripples, and clean Shadow DOM isolation. |
| **Multi-Model Per Provider** | Save multiple models under one provider (e.g. `deepseek-chat` + `deepseek-reasoner`, or `gpt-4o` + `o3-mini`) and switch instantly from the composer. |
| **Unified Local Bridge** | Zero-dependency Node.js bridge (`cortexa-bridge`) with built-in MCP server for **Claude Code CLI**, **Codex CLI**, **Grok (xAI)**, and **DeepSeek**. |
| **Queue & Instant Cut-In** | Keep typing while Cortexa runs. Press `Enter` to queue, or `Ctrl+Enter` / `Cmd+Enter` to interrupt and run immediately. |
| **100% Local & Private** | All API keys, profiles, bridge tokens, and chat history stay strictly in browser local storage. No backend, no tracking, no telemetry. |

---

## Real-World Use Cases

| Scenario | Example Prompt |
| --- | --- |
| **Targeted Element Action** | *(Pick a tab or button)* `Click this element and extract the resulting items into a Markdown table.` |
| **Research & Comparison** | `Extract the top 5 repositories on this page with language, stars today, and a one-line summary, then open #1 and summarize its README.` |
| **Dynamic / Lazy-Loaded Pages** | `Summarize the key points of this article and list all cited data points and sources.` |
| **Form Filling & QA** | `Fill in this registration form with test data, check validation messages, and stop before submitting so I can review.` |
| **Multi-Tab Synthesis** | `Compare the pricing tables across my open tabs and output a side-by-side feature matrix.` |
| **Frontend & API Debugging** | `Inspect console errors and failed network requests on this page, then explain the likely root cause.` |

---

## Quick Start

### Option 1: Install from GitHub Releases (Recommended)
1. Download `cortexa-0.0.3.zip` from [GitHub Releases](https://github.com/Gh0xE9/Cortexa/releases) and unzip it.
2. Open `chrome://extensions` in Chrome and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the extracted folder.
4. Click the **Cortexa** icon in Chrome's toolbar to open the side panel, click the gear icon to configure a model or local bridge, and start automating.

### Option 2: Build from Source
Requirements: **Node.js 20+**

```bash
git clone https://github.com/Gh0xE9/Cortexa.git
cd Cortexa
npm ci
npm run build:min
npm test
```

Load the `dist/` folder (or `extension/`) via **Load unpacked** in `chrome://extensions`.

To build release archives (`release/cortexa-0.0.3.zip` and `release/cortexa-bridge-0.0.3.zip`):

```bash
npm run pack:min
```

---

## Supported Models & Local Bridge

### Built-In Providers (OpenAI-Compatible)
- **Local**: Ollama, LM Studio, vLLM, or any local OpenAI-compatible server
- **Cloud**: OpenAI, DeepSeek, Grok (xAI), Kimi (Moonshot), Zhipu GLM, Qwen, or any custom endpoint

### Unified Local Bridge (`cortexa-bridge`)
Connect Cortexa to your local AI CLI tools with zero npm dependencies:
- **Claude Code CLI**
- **Codex CLI**
- **Grok (xAI)** via `XAI_API_KEY`
- **DeepSeek** via `DEEPSEEK_API_KEY`

Open **Settings -> Models & Endpoints -> Local Bridge**, download `cortexa-bridge-0.0.3.zip` (or copy the built-in **Auto-Setup Prompt** directly into Claude Code / Codex / Cursor), and paste the returned Bridge URL and Token back into Cortexa.

Or run it directly from source:

```bash
npm run bridge
```

---

## Action Permissions & Safety

Switch approval tiers anytime from the composer bar or Settings:

| Mode | Behavior |
| --- | --- |
| **Request Review** | Prompts before executing page scripts, uploading files, making cross-origin/non-GET requests, reading/writing cookies, or closing tabs. |
| **Auto** | Runs routine scripts, HTTP requests, and tab actions automatically; asks only for local file uploads, sensitive cookie values, or loopback/private network probes. |
| **Turbo** | Auto-approves all browser actions without popups for uninterrupted automation. |

Read the full [Privacy Policy](PRIVACY.md).

---

## License

[MIT](LICENSE)
