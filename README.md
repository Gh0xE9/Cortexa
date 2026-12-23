<div align="center">

<img src="extension/icons/icon128.png" alt="Cortexa" width="76" height="76" />

# Cortexa

**The Local-First AI Browser Agent You Can Actually Watch**

Read any webpage, pick exact elements with a built-in DevTools inspector, watch every move through a steady macOS-style virtual cursor, and automate multi-step web workflows directly from Chrome's native side panel — powered by your own local models, cloud APIs, or local CLI agents.

**English** | [简体中文](README.zh-CN.md)

[![Version](https://img.shields.io/badge/version-0.0.4-4F5BD5?style=flat-square)](https://github.com/Gh0xE9/Cortexa/releases)
[![Chrome](https://img.shields.io/badge/Chrome-%E2%89%A5%20120-0EA5E9?style=flat-square)](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
[![Manifest](https://img.shields.io/badge/Manifest-V3-10B981?style=flat-square)](extension/manifest.json)
[![License](https://img.shields.io/badge/License-MIT-111827?style=flat-square)](LICENSE)

</div>

<p align="center">
  <img src="docs/screenshots/hero-workspace.jpg" alt="Cortexa v0.0.4 — AI Browser Agent You Can Watch" width="100%" />
</p>

---

## What's New in v0.0.4

- **One Name Everywhere**: the old `mapus` naming is gone — storage keys, background globals, port name, bridge headers and the LICENSE all read **Cortexa**. Existing data migrates itself on first launch, so your model settings and threads survive the rename.
- **A Local Bridge That Actually Talks to Your CLI**: MCP tools now carry proper annotations, so **Codex CLI** stops silently refusing every browser tool call; tool results are no longer dropped by a too-short timeout; a CLI that exits without saying anything now reports a real error instead of an empty reply; and **Grok / DeepSeek** stream their answer token by token, like the built-in backend.
- **Your System Prompt Works in Bridge Mode**: the prompt you write in Settings is finally sent to Claude Code / Codex / Grok / DeepSeek instead of being ignored.
- **Backup & Restore**: Settings → **Local Data & About** → **Export / Import** saves and restores model settings, model profiles and every conversation as one JSON file.
- **Stable Extension ID**: `npm run key:dev` pins the extension ID to a fixed public key — rebuilding or moving the folder no longer orphans your local data.
- **Cleaner Side Panel**: the duplicated `Step 1 / 150 · Running` line at the bottom of the composer is gone, and Chinese typography got a proper pass (CJK/Latin spacing, real heading elements, higher-contrast secondary text).
- **Upload-Ready Packaging**: the Chrome Web Store archive now keeps `manifest.json` at its root, so it can actually be uploaded.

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
1. Download `cortexa-0.0.4.zip` from [GitHub Releases](https://github.com/Gh0xE9/Cortexa/releases) and unzip it.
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

To build release archives (`release/cortexa-0.0.4.zip` and `release/cortexa-bridge-0.0.4.zip`):

```bash
npm run pack:min
```

### Extension ID & Local Data Safety

**How you load Cortexa decides your extension ID — and where your data lives.** Chrome derives the ID of an unpacked extension from the **absolute path** of the loaded folder. Rebuild into a different folder and Chrome treats it as a *different extension* with a brand-new `chrome.storage.local` namespace — settings, model profiles and conversation history appear to vanish (they are still sitting under the old ID).

| Install method | Extension ID | Local data |
| --- | --- | --- |
| Release zip | Fixed by the release public key | Stable across rebuilds |
| `Load unpacked` → `dist/` | Derived from the folder's absolute path | Tied to that exact path |
| `Load unpacked` → `dist/` after `npm run key:dev` | Fixed by `manifest.key` | Stable forever |

Pin the ID once and it never moves again:

```bash
npm run key:id    # print the current extension ID and whether it is pinned
npm run key:dev   # pin it: writes a public key into extension/manifest.json
```

`npm run key:dev` keeps a development private key at `~/.cortexa/cortexa-dev.pem` (outside the repo) and writes only its **public** key into `extension/manifest.json` — public keys are not secret, so the manifest stays under version control and both `extension/` and `dist/` share one ID.

> Pinning changes the ID **once**. Export a backup before pinning, then import it afterwards — otherwise the old history stays stranded under the previous ID.

**Back up before you rebuild.** Settings → **Local Data & About** → **Export backup** saves your model settings, model profiles and every conversation as a single JSON file. **Import backup** restores them on another browser, after a reinstall, or right after pinning the ID.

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

Open **Settings -> Models & Endpoints -> Local Bridge**, download `cortexa-bridge-0.0.4.zip` (or copy the built-in **Auto-Setup Prompt** directly into Claude Code / Codex / Cursor), and paste the returned Bridge URL and Token back into Cortexa.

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
