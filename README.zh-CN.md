<div align="center">

<img src="extension/icons/icon128.png" alt="Cortexa" width="76" height="76" />

# Cortexa

**看得见每一步操作的本地优先 AI 浏览器智能体**

在任意网页上读取内容、用内置 F12 检查器精准选取元素、通过 macOS 风格虚拟鼠标实时观看 AI 的每一步动作，直接在 Chrome 原生侧边栏里完成多步骤网页自动化 — 支持本地模型、云端 API 与统一本地桥接，所有数据仅保存在本机。

[English](README.md) | **简体中文**

[![Version](https://img.shields.io/badge/version-0.0.4-4F5BD5?style=flat-square)](https://github.com/Gh0xE9/Cortexa/releases)
[![Chrome](https://img.shields.io/badge/Chrome-%E2%89%A5%20120-0EA5E9?style=flat-square)](https://developer.chrome.com/docs/extensions/reference/api/sidePanel)
[![Manifest](https://img.shields.io/badge/Manifest-V3-10B981?style=flat-square)](extension/manifest.json)
[![License](https://img.shields.io/badge/License-MIT-111827?style=flat-square)](LICENSE)

</div>

<p align="center">
  <img src="docs/screenshots/hero-workspace.jpg" alt="Cortexa v0.0.4 — 看得见每一步操作的 AI 浏览器智能体" width="100%" />
</p>

---

## v0.0.4 重磅更新

- **全局统一叫 Cortexa**：旧产品名 `mapus` 已彻底清除 —— 存储键、后台全局对象、端口名、桥接请求头与 LICENSE 全部改为 Cortexa。首次启动会自动迁移旧数据，模型配置与会话记录不会因为改名而丢失。
- **本地桥接真正打通各家 CLI**：MCP 工具补齐了标准注解，**Codex CLI** 不再静默拒绝全部浏览器工具调用；工具结果不再因为回传超时过短而丢失；CLI 正常退出却没说话时，现在会给出明确错误而不是一条空白回复；**Grok / DeepSeek** 也改成了逐字流式输出，与内置后端保持一致。
- **系统提示词在桥接模式下也生效**：设置里写的提示词现在会真正传给 Claude Code / Codex / Grok / DeepSeek，不再被悄悄丢弃。
- **导出 / 导入备份**：设置页 → **本地数据与关于** → **导出备份 / 导入备份**，把模型配置、模型档案与全部会话存成一个 JSON 文件，随时恢复。
- **扩展 ID 可固定**：`npm run key:dev` 会把扩展 ID 钉在一个固定公钥上，重建或换目录加载都不会再让本地数据失联。
- **侧边栏更干净**：底部与消息区重复的「第 1 / 150 步 · 执行中」已移除；中文排版做了整体优化（CJK 与拉丁自动留白、真正的标题层级、二级文字对比度提升）。
- **发布包结构修正**：Chrome Web Store 上传包现在把 `manifest.json` 放在压缩包根目录，可直接上传。

---

## 产品特性展示

### 一点即选，精准下达指令
不用再费力用文字描述“右上角第二个蓝色按钮”。用 F12 盒模型检查器在页面上直接点选任意节点，拖入对话即可让 AI 精准操作。

<p align="center">
  <img src="docs/screenshots/feature-element-picker.jpg" alt="Cortexa 类 F12 网页元素选取器" width="100%" />
</p>

### 每一步动作，全程清晰可见
随时掌握智能体在页面上做了什么。虚拟鼠标运行在隔离的 Shadow DOM 中（不污染页面样式，也不干扰 DOM 读取），从开始思考到最终回复全程陪伴。

<p align="center">
  <img src="docs/screenshots/feature-virtual-cursor.jpg" alt="Cortexa macOS 风格虚拟鼠标" width="100%" />
</p>

### 任意模型，100% 本地掌控
单厂商支持同时配置多个模型并在侧边栏一键切换；通过零依赖本地桥接（内置 MCP Server）接入 Claude Code / Codex CLI；配合三档操作审批权限，兼顾安全与效率。

<p align="center">
  <img src="docs/screenshots/feature-multi-model.jpg" alt="Cortexa 多模型配置与三档审批权限" width="100%" />
</p>

---

## 核心能力一览

| 能力 | 说明 |
| --- | --- |
| **跨站点原生侧边栏** | 常驻 Chrome 原生侧边栏，切换任意标签页不丢上下文，不锁死单一网站。 |
| **完整 CDP 浏览器操控** | 基于 Chrome DevTools Protocol（`chrome.debugger`）与隔离页面脚本，支持 DOM 快照、延迟加载/接口数据、网络与控制台日志、真实点击、打字、快捷键、滚动、文件上传、截图与标签页管理。 |
| **类 F12 元素选取器** | 还原 DevTools 盒模型与 Flex/Grid 虚线布局框，选中即注入结构化上下文。 |
| **常驻虚拟鼠标** | macOS 风格指针 + 实时状态胶囊 + 点击波纹，Shadow DOM 隔离零干扰。 |
| **单厂商多模型配置** | 同一服务商下可一次配置多个模型（如 `deepseek-chat` 与 `deepseek-reasoner`），在输入框底部下拉直接切换。 |
| **统一本地桥接** | 零第三方依赖的 Node.js 本地桥（`cortexa-bridge`，内置 MCP Server），接入 **Claude Code CLI**、**Codex CLI**、**Grok (xAI)** 与 **DeepSeek**。 |
| **消息排队与随时插队** | 执行过程中可继续输入，按 `Enter` 自动排队顺序执行，按 `Ctrl+Enter` / `Cmd+Enter` 立即打断并优先执行。 |
| **100% 本地存储与隐私** | 所有 API Key、模型配置、桥接 Token 与历史会话均仅保存在本机浏览器存储，无后端、无埋点、无遥测。 |

---

## 典型应用场景

| 场景 | 示例指令 |
| --- | --- |
| **精准元素操作** | *（先点击选取某个标签或按钮）* `点击这个元素，把展开后的内容整理成 Markdown 表格。` |
| **信息调研与对比** | `提取当前页面前 5 个项目整理成 Markdown 表格（含语言、今日新增和一句话简介），然后点进第 1 个项目总结它的 README 亮点。` |
| **长文与动态网页总结** | `总结这篇文章的核心观点，并列出文中的所有关键数据与来源。` |
| **自动填表与测试** | `帮我用测试数据填写当前表单，检查校验提示，填完后停在提交按钮前让我确认。` |
| **跨标签页信息整合** | `对比我当前打开的几个产品价格页，输出一份功能与价格对比矩阵。` |
| **前端与接口排查** | `查看当前页面的控制台报错和失败的网络请求，定位可能的原因。` |

---

## 快速开始

### 方式一：从 GitHub Releases 直接安装（推荐）
1. 前往 [GitHub Releases](https://github.com/Gh0xE9/Cortexa/releases) 下载 `cortexa-0.0.4.zip` 并解压。
2. 在 Chrome 地址栏打开 `chrome://extensions`，打开右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选择解压后的目录。
4. 点击浏览器右上角 **Cortexa** 图标打开侧边栏，点击齿轮进入设置页配置模型或本地桥接即可使用。

### 方式二：从源码构建
环境要求：**Node.js 20+**

```bash
git clone https://github.com/Gh0xE9/Cortexa.git
cd Cortexa
npm ci
npm run build:min
npm test
```

在 `chrome://extensions` 中加载项目根目录下的 `dist/`（或 `extension/`）文件夹即可运行。

打包发布压缩包（生成 `release/cortexa-0.0.4.zip` 与 `release/cortexa-bridge-0.0.4.zip`）：

```bash
npm run pack:min
```

### 扩展 ID 与本地数据安全

**加载方式决定扩展 ID，也决定数据存在哪里。** Chrome 对「加载已解压的扩展程序」用**目录绝对路径**推导扩展 ID：重建到另一个目录，Chrome 就把它当成*另一个扩展*，配上一个全新的 `chrome.storage.local` 命名空间 —— 配置、模型档案与会话记录像凭空消失（其实还留在旧 ID 下）。

| 安装方式 | 扩展 ID | 本地数据 |
| --- | --- | --- |
| 官方发布 zip | 由发布公钥固定 | 重建后依然稳定 |
| `加载已解压的扩展程序` → `dist/` | 由目录绝对路径推导 | 绑定在那一个路径上 |
| 执行 `npm run key:dev` 后再加载 | 由 `manifest.key` 固定 | 永久稳定 |

一次性固定，之后 ID 再也不会变：

```bash
npm run key:id    # 查看当前扩展 ID，以及是否已固定
npm run key:dev   # 固定 ID：把公钥写入 extension/manifest.json
```

`npm run key:dev` 会把开发私钥保存在仓库之外的 `~/.cortexa/cortexa-dev.pem`，而 `extension/manifest.json` 里只写入**公钥**（公钥不是机密，可以进版本库），于是 `extension/` 与 `dist/` 共享同一个 ID。

> 固定 ID 会**变化一次**。请先「导出备份」再固定，之后再「导入备份」，否则旧历史会留在旧 ID 下。

**重建之前先备份。** 设置页 → **本地数据与关于** → **导出备份**，把模型配置、模型档案与全部会话存成一个 JSON 文件；换浏览器、重装扩展或固定 ID 之后，用 **导入备份** 一键恢复。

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

打开 **设置 -> 模型与接口 -> 本地桥接**，下载 `cortexa-bridge-0.0.4.zip` 或直接复制页面里的**一键自动配置提示词**发给 Claude Code / Codex / Cursor，随后将返回的桥地址与 Token 填入即可。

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
