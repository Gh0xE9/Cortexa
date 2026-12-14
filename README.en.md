<div align="center">

<img src="./extension/icons/icon128.png" width="76" height="76" alt="Cortexa">

# Cortexa

**An AI Browser Agent Workspace Built into Your Chrome Side Panel**

Chat directly beside any webpage and let AI truly see and operate your browser: summarize pages, extract structured tables, fill forms, click interactive elements, manage tabs, inspect network requests and console errors, and analyze screenshots — seamlessly across every tab.

<p>
  <img src="https://img.shields.io/badge/version-0.0.2-111111?style=flat-square" alt="version">
  <img src="https://img.shields.io/badge/Chrome-%E2%89%A5%20120-111111?style=flat-square" alt="chrome">
  <img src="https://img.shields.io/badge/Manifest-V3-111111?style=flat-square" alt="manifest">
  <img src="https://img.shields.io/badge/License-MIT-111111?style=flat-square" alt="license">
</p>

<p>
  <a href="./README.md">简体中文</a> · <b>English</b>
</p>

</div>

---

## Preview

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/sidepanel-chat.png" width="100%" alt="Side Panel Chat (Light)"><br>
      <sub><b>Side Panel (Light)</b> · Reasoning + Tool Timeline + Markdown Table & Code Copy</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/sidepanel-dark.png" width="100%" alt="Side Panel Chat (Dark)"><br>
      <sub><b>Side Panel (Dark)</b> · Streaming Output + Message Queue & One-Click Prioritize</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/screenshots/settings-light.png" width="100%" alt="Settings Page (Light)"><br>
  <sub><b>Dedicated Settings (Light)</b> · Multi-Local Model Profiles + Step Budget Presets</sub>
</p>

<p align="center">
  <img src="./docs/screenshots/settings-dark.png" width="100%" alt="Settings Page (Dark)"><br>
  <sub><b>Dedicated Settings (Dark)</b> · Local Bridge Download & Auto-Setup Prompt for External Agents</sub>
</p>

---

## Use Cases

### 1. Structured Web Data Extraction & Comparison
Open any listing page (GitHub Trending, e-commerce search results, leaderboards, or job boards) and have Cortexa parse the live DOM into a clean Markdown table or structured summary.
> Sample prompt: `Extract the top 10 items on this page with their key metrics and descriptions into a Markdown table, and compare the top 3.`

### 2. Autonomous Page Interaction & Multi-Step Flows
Powered by Chrome DevTools Protocol (CDP), Cortexa inspects interactive elements, clicks buttons, fills forms, switches filters, and navigates multi-step pages — while pausing for confirmation before irreversible actions.
> Sample prompt: `Filter this page for the top TypeScript repositories this week, open the #1 repo, and summarize its core features and installation steps.`

### 3. Frontend Debugging & Network Inspection
Skip digging through DevTools tabs manually: ask Cortexa to inspect failed network requests, console errors, and DOM state on the active page to pinpoint root causes fast.
> Sample prompt: `Check console errors and failed network requests on this page, list the failing endpoints with status codes, and suggest likely causes.`

### 4. Cross-Tab Research with Queued Multi-Tasking
Switch freely across tabs while keeping one continuous conversation thread. Keep typing follow-up instructions while Cortexa works — press `Enter` to queue them in order, or `Ctrl / Cmd + Enter` to prioritize an urgent prompt immediately.
> Sample prompt: `Summarize the approach on this tab first; then after I switch to the next tab, compare both solutions side by side.`

---

## Core Features

- **Message Queue & Instant Prioritize**: Keep typing while AI is running — press `Enter` (or click **Queue**) to enqueue follow-up instructions for automatic FIFO execution, or press `Ctrl / Cmd + Enter` (or click **Prioritize**) to abort the active turn and run an urgent instruction immediately.
- **Full Browser Control (CDP-Driven)**: Supports DOM structure snapshots, real clicks and typing, keyboard input, scrolling, select menus, file uploads, dialog handling, network inspection, console logs, full-page screenshots, tab management, and main-world script evaluation.
- **Global Cross-Tab Conversations**: Switch between sites and tabs freely while keeping your conversation thread intact; tool targets automatically follow the active tab.
- **Multiple Local Models & Cloud APIs**: Configure and switch between multiple local endpoints (**Ollama** / **LM Studio** / **vLLM**) and OpenAI-compatible cloud APIs (OpenAI / **Grok (xAI)** / DeepSeek / Kimi / Zhipu / Qwen / custom), with one-click `/v1/models` discovery and full thinking-mode (`reasoning_content`) support.
- **Unified Zero-Dependency Local Bridge (`cortexa-bridge`)**: Built-in [`bridge/cortexa-bridge`](./bridge/cortexa-bridge) exposes all browser tools via an embedded MCP Server and natively supports **Claude Code CLI**, **Codex CLI**, **Grok**, and **DeepSeek**.
- **Full i18n (English / Simplified Chinese)**: Complete Chrome `_locales` support plus live language switching (Browser Default / Simplified Chinese / English) synced in real time between the side panel and settings tab.
- **Agent-Assisted Bridge Setup**: Settings includes direct download links and a one-click copyable prompt for Claude Code, Codex CLI, or Cursor to automatically install, start, verify the bridge, and print the Bridge URL and Token.
- **Clean, Responsive Interface**: Smooth gradient streaming output, lightweight code syntax highlighting with one-click copy, stepped tool execution cards, Light / Dark / System themes, and zero content-script injection.

---

## Quick Install (No Build Required)

> Requires Chrome / Edge **120+**. Regular users do not need Node.js.

### Option 1: Download from Releases (Recommended)
1. Download the latest `cortexa-0.0.2.zip` from [Releases](https://github.com/icecliffs/cortexa/releases) and extract it.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked** and select the extracted `cortexa/` folder.

### Option 2: Clone This Repository
```bash
git clone https://github.com/icecliffs/cortexa.git
```
Open `chrome://extensions` -> enable **Developer mode** -> click **Load unpacked** -> select the **`extension/`** directory.

---

## Model Configuration

Click the Cortexa toolbar icon to open the side panel, then click the Settings icon in the top-right corner:

### 1. Local Models (Ollama / LM Studio / vLLM)
1. Click **Add Model** and choose **Ollama** (`http://127.0.0.1:11434/v1`) or **LM Studio** (`http://127.0.0.1:1234/v1`).
2. Click **Fetch Models** to discover locally loaded models and pick one.
3. Leave **API Key** empty for local servers, click **Test Connection**, then click **Add & Use**.
4. Add as many local or cloud profiles as you like and switch anytime from the bottom-left composer menu.

### 2. Cloud APIs (OpenAI / DeepSeek / Grok / Kimi / Custom)
1. Select a preset or **Custom endpoint**, fill in Base URL, Model ID, and API Key (stored locally in `chrome.storage.local` only).
2. Full support for reasoning models (such as `deepseek-reasoner`) across multi-step tool calls.

### 3. Optional: Unified Local Bridge (Claude Code / Codex CLI / Grok / DeepSeek)

In Settings -> **Execution Backend**, switch to **Local Bridge**. You can download `cortexa-bridge-0.0.2.zip` directly or copy the built-in setup prompt into Claude Code / Codex / Cursor so it installs, starts, and outputs your Bridge URL and Token automatically. Or start it manually:

```bash
# Start the unified local bridge (default http://127.0.0.1:7356; auto-detects claude / codex / XAI_API_KEY / DEEPSEEK_API_KEY)
npm run bridge
```

Paste the printed **Bridge URL** and **Bridge Token** back into Settings, then click **Test Connection** -> **Fetch Models** -> **Save & Enable**.

---

## Development & Packaging

Node.js (>= 20) is only required when editing `src/sidepanel/` React source files or building release zips:

```bash
npm install
npm run build:ui     # Rebuild extension/sidepanel/app.bundle.js
npm test             # Run all unit tests
npm run pack:min     # Build release/cortexa-0.0.2.zip and release/cortexa-bridge-0.0.2.zip
```

---

## Credits & License

- Originally refactored from the browser control and agent foundation of [MAPUS](https://github.com/icecliffs/MAPUS).
- Released under the [MIT License](./LICENSE).
