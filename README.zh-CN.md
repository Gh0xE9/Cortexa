<div align="center">

<img src="extension/icons/icon128.png" alt="Cortexa" width="72" height="72" />

# Cortexa

**运行在 Chrome 侧边栏里的本地优先 AI 浏览器智能体**

在任意网页上读取内容、提取结构化表格、点击元素、填写表单、跨标签页整理信息、排查网络请求与控制台报错 — 支持本地模型、云端 API 与统一本地桥接，所有数据仅保存在本机。

[English](README.md) | **简体中文**

[![Version](https://img.shields.io/badge/version-0.0.2-111827?style=flat-square)](https://github.com/Gh0xE9/Cortexa/releases)
[![Chrome](https://img.shields.io/badge/Chrome-%E2%89%A5%20120-2563EB?style=flat-square)](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
[![Manifest](https://img.shields.io/badge/Manifest-V3-059669?style=flat-square)](extension/manifest.json)
[![License](https://img.shields.io/badge/License-MIT-4F46E5?style=flat-square)](LICENSE)

</div>

---

<p align="center">
  <img src="docs/screenshots/hero-workspace.jpg" alt="Cortexa 侧边栏工作台" width="100%" />
</p>

## 核心特性

- **跨站点通用侧边栏**：常驻 Chrome 原生侧边栏，切换任意标签页都能无缝协作，不锁死单一网站。
- **完整浏览器操控能力**：基于 Chrome DevTools Protocol（`chrome.debugger`）与页面辅助脚本，支持 DOM 快照、延迟加载/接口数据读取、点击、输入、快捷键、滚动、文件上传、截图分析与标签页管理。
- **单厂商多模型配置**：同一服务商下可一次配置多个模型（例如 DeepSeek 下同时配置 `deepseek-chat` 与 `deepseek-reasoner`），在侧边栏底部下拉直接切换，无需重复填写接口与密钥。
- **统一本地桥接（`cortexa-bridge`）**：零第三方依赖的 Node.js 本地桥（内置 MCP Server），统一接入 **Claude Code CLI**、**Codex CLI**、**Grok (xAI)** 与 **DeepSeek**；设置页提供一键复制的自动配置提示词，发给本地智能体即可自动下载、注册并启动。
- **消息排队与随时插队**：智能体执行过程中可继续输入，按 `Enter` 自动进入队列顺序执行，按 `Ctrl+Enter` / `Cmd+Enter` 立即打断当前轮并优先执行新指令。
- **三档操作审批权限**：输入框底部一键切换 **请求审查（Request Review）**、**智能自动（Auto）** 与 **全自动（Turbo）**，兼顾安全与效率。
- **100% 本地存储与隐私保护**：所有 API Key、模型配置、桥接 Token 与历史会话均仅保存在本机浏览器存储，无开发者后端、无埋点、无遥测。

---

## 界面与功能展示

### 任意网页深度读取与结构化提炼
即使遇到动态渲染或延迟加载的复杂网页，Cortexa 也能自动读取页面与底层接口，输出清晰的要点总结与 Markdown 表格。

<p align="center">
  <img src="docs/screenshots/feature-live-agent.jpg" alt="Cortexa 网页实时提取与总结" width="100%" />
</p>

### 多模型配置、自主步数策略与本地桥接
在独立设置页中统一管理 Ollama / LM Studio / vLLM 本地模型、各大云端 API、单轮工具步数预算（轻量 / 标准 / 深度 / 长程）与本地桥接，修改实时同步到侧边栏。

<p align="center">
  <img src="docs/screenshots/feature-multi-model.jpg" alt="Cortexa 多模型设置页" width="100%" />
</p>

---

## 典型应用场景

| 场景 | 示例指令 |
| --- | --- |
| **信息调研与对比** | `提取当前页面前 5 个项目整理成 Markdown 表格（含语言、今日新增和一句话简介），然后点进第 1 个项目总结它的 README 亮点。` |
| **长文与动态网页总结** | `总结这篇文章的核心观点，并列出文中的所有关键数据与来源。` |
| **自动填表与测试** | `帮我用测试数据填写当前表单，检查校验提示，填完后停在提交按钮前让我确认。` |
| **跨标签页信息整合** | `对比我当前打开的几个产品价格页，输出一份功能与价格对比矩阵。` |
| **前端与接口排查** | `查看当前页面的控制台报错和失败的网络请求，定位可能的原因。` |

---

## 快速开始

### 方式一：从 GitHub Releases 直接安装（推荐）
1. 前往 [GitHub Releases](https://github.com/Gh0xE9/Cortexa/releases) 下载 `cortexa-0.0.2.zip` 并解压。
2. 在 Chrome 地址栏打开 `chrome://extensions`，打开右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录。
4. 点击浏览器右上角 **Cortexa** 图标打开侧边栏，点击齿轮进入设置页配置模型或本地桥接即可使用。

### 方式二：从源码构建
环境要求：Node.js 20+

```bash
git clone https://github.com/Gh0xE9/Cortexa.git
cd Cortexa
npm install
npm run build:ui
npm test
```

在 `chrome://extensions` 中加载项目根目录下的 `extension/` 文件夹即可运行。

打包发布压缩包（生成 `release/cortexa-<version>.zip` 与 `release/cortexa-bridge-<version>.zip`）：

```bash
npm run pack:min
```

---

## 支持的模型与统一本地桥接

### 内置多模型支持（OpenAI 兼容）
- **本地模型**：Ollama、LM Studio、vLLM 或任意本地 OpenAI 兼容服务
- **云端接口**：OpenAI、DeepSeek、Grok (xAI)、Kimi (Moonshot)、智谱 GLM、通义千问及自定义接口

### 统一本地桥接（`cortexa-bridge`）
零 npm 依赖，一条命令即可将本机 CLI 智能体接入浏览器侧边栏：
- **Claude Code CLI**
- **Codex CLI**
- **Grok (xAI)**（通过 `XAI_API_KEY`）
- **DeepSeek**（通过 `DEEPSEEK_API_KEY`）

打开 **设置 -> 模型与接口 -> 本地桥接**，下载 `cortexa-bridge-0.0.2.zip` 或直接复制页面里的**一键自动配置提示词**发给 Claude Code / Codex / Cursor，随后将返回的桥地址与 Token 填入即可。

也可以在仓库内直接启动：

```bash
npm run bridge
```

---

## 权限审批与隐私安全

支持在输入框右下角与设置页实时切换三档审批策略：

| 模式 | 说明 |
| --- | --- |
| **请求审查（Review）** | 执行页面脚本、上传文件、跨域或非 GET 请求、读写 Cookie、关闭标签页前均弹窗确认。 |
| **智能自动（Auto）** | 常规脚本、HTTP 请求和标签页管理自动放行，仅在上传本地文件、读取敏感 Cookie 或访问本地/内网地址时确认。 |
| **全自动（Turbo）** | 全自动审批，所有浏览器操作无需弹窗确认，适合连续自动化任务。 |

完整隐私声明请参阅 [PRIVACY.md](PRIVACY.md)。

---

## 开源协议

[MIT](LICENSE)
