# Cortexa Privacy Policy

Last updated: December 15, 2026

Cortexa is a local-first Chrome side-panel AI browser agent extension. We are committed to protecting your privacy and giving you full control over your data.

## 1. Data Storage (100% Local)
All Cortexa configuration, model profiles, API keys, local bridge tokens, and conversation history are stored exclusively on your own device using Chrome's local extension storage (`chrome.storage.local`). Cortexa does not operate any backend server, telemetry endpoint, analytics tracker, or cloud database.

## 2. How Page Content & Commands Are Processed
Cortexa only reads or interacts with browser tabs when you actively send a prompt or enable page context:
- **User-Configured AI Provider**: When you send a message, your prompt and the page observations you ask Cortexa to inspect are sent directly from your browser to the AI API endpoint you configured (for example, your local Ollama / LM Studio server, your local `cortexa-bridge`, or your chosen cloud provider such as OpenAI, DeepSeek, Grok, Kimi, Zhipu, or Qwen) using your own API key or local bridge token.
- **No Intermediary Servers**: Cortexa never routes your prompts, page content, cookies, or credentials through any developer-owned or third-party proxy server.

## 3. Browser Permissions Used
Cortexa requests only the permissions required to operate as a general-purpose browser automation agent:
- `sidePanel`: Renders the Cortexa conversational workspace in Chrome's side panel.
- `activeTab` & `tabs`: Reads active tab metadata (URL, title) and switches, opens, or manages tabs when requested.
- `scripting` & `host_permissions` (`*://*/*`): Reads DOM snapshots and visible page text on websites you visit when you ask Cortexa to inspect or automate them.
- `debugger`: Performs reliable browser automation via Chrome DevTools Protocol (clicking, typing, key presses, screenshots, network/console inspection, and file uploads) strictly while an agent run is active, and detaches automatically when idle.
- `cookies`: Inspects or diagnoses site cookies only when you explicitly request storage inspection or HTTP diagnostics (gated behind user approval in Review / Auto permission modes).
- `storage` & `unlimitedStorage`: Persists your local model profiles, preferences, and conversation threads locally on your device.

## 4. User Controls & Safety
- You can choose between three approval tiers (`Request Review`, `Auto`, and `Turbo`) at any time.
- You can toggle automatic page context attachment on or off directly from the composer bar.
- You can clear all locally stored conversation history at any time in **Settings -> Data & About**, or remove all stored data by uninstalling the extension.

## 5. Data Sharing & Selling
We do not collect, sell, rent, or transfer your personal data or browsing history to any third party.

## 6. Contact
If you have questions about this Privacy Policy, please open an issue at:
https://github.com/Gh0xE9/Cortexa/issues
