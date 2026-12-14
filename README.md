<div align="center">

<img src="./extension/icons/icon128.png" width="76" height="76" alt="Cortexa">

# Cortexa

**装进 Chrome 侧边栏的 AI 浏览器智能体工作台**

在浏览器右侧直接对话，让 AI 真正「看见」并操控你的浏览器：总结网页、提取表格、填写表单、点击交互、管理标签页、抓包查错、截图分析——跨站点通用，无需离开当前页面。

<p>
  <img src="https://img.shields.io/badge/version-0.0.1-111111?style=flat-square" alt="version">
  <img src="https://img.shields.io/badge/Chrome-%E2%89%A5%20120-111111?style=flat-square" alt="chrome">
  <img src="https://img.shields.io/badge/Manifest-V3-111111?style=flat-square" alt="manifest">
  <img src="https://img.shields.io/badge/License-MIT-111111?style=flat-square" alt="license">
</p>

<p>
  <b>简体中文</b> · <a href="./README.en.md">English</a>
</p>

</div>

---

## 界面预览

<table>
  <tr>
    <td align="center" width="50%">
      <img src="./docs/screenshots/sidepanel-chat.png" width="100%" alt="侧边栏对话（浅色）"><br>
      <sub><b>侧边栏对话（浅色）</b> · 思考过程 + 工具执行流 + Markdown 表格</sub>
    </td>
    <td align="center" width="50%">
      <img src="./docs/screenshots/sidepanel-dark.png" width="100%" alt="侧边栏对话（深色）"><br>
      <sub><b>侧边栏对话（深色）</b> · 流式思考 + 消息排队与一键插队</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="./docs/screenshots/settings-light.png" width="100%" alt="独立设置页（浅色）"><br>
  <sub><b>独立设置页（浅色）</b> · 多本地模型管理 + 分档执行步数</sub>
</p>

<p align="center">
  <img src="./docs/screenshots/settings-dark.png" width="100%" alt="独立设置页（深色）"><br>
  <sub><b>独立设置页（深色）</b> · 本地桥接下载与外部 Agent 一键自动配置引导</sub>
</p>

---

## 应用场景

### 1. 网页数据批量提取与对比表格
打开任意列表页（如 GitHub Trending、电商商品搜索页、榜单或招聘列表），直接让 Cortexa 读取页面结构并输出结构化 Markdown 表格或 JSON。
> 示例指令：`提取当前页面前 10 条项目名称、核心指标和简介，按热度整理成表格，并给出前 3 名的亮点对比。`

### 2. 自主页面操控与多步表单交互
基于 CDP 真实操控浏览器：自动识别页面按钮、输入框与下拉框，完成筛选、翻页、填写表单、点击跳转等连续步骤，涉及支付或删除等敏感动作前自动停下向你确认。
> 示例指令：`帮我在当前页面筛选本周最热门的 TypeScript 项目，点开排第一的仓库并总结它的核心功能与安装步骤。`

### 3. 前端联调、接口抓包与报错排查
开发或排查线上网页问题时，无需手翻 DevTools：让 Cortexa 直接查看当前页面的网络请求状态、控制台报错与页面元素结构，快速定位异常接口并给出排查建议。
> 示例指令：`检查当前页面的控制台报错和失败的网络请求，列出出错接口、状态码与可能原因。`

### 4. 跨标签页调研与排队连续执行
在不同网页和标签页之间自由切换，右侧对话上下文保持连续；AI 执行当前任务时可以继续输入后续指令按 `Enter` 排队，遇到临时想法按 `Ctrl + Enter` 一键插队。
> 示例指令：`先总结这个标签页的核心方案；接下来我切到下一个标签页后，把两者的优缺点做个横向对比。`

---

## 核心特性

- **消息排队与一键插队**：AI 正在执行时可继续输入后续指令，按 `Enter`（或点击「排队」）加入队列按序自动执行；遇到紧急需求可按 `Ctrl / Cmd + Enter` 或点击「插队」，立即中断当前轮次并优先执行。
- **真正操控浏览器（CDP 驱动）**：支持页面结构快照、真实点击与输入、按键、滚动、下拉选择、文件上传、弹窗处理、网络请求查看、控制台日志、整页截图、标签页管理与主世界脚本执行。
- **跨站点全局对话**：在不同网页与标签页之间自由切换，右侧对话流保持连续不中断，工具目标自动跟随当前活跃标签页。
- **多本地模型 & 云端 API 一键切换**：原生支持同时配置多个本地模型（**Ollama** / **LM Studio** / **vLLM**）与云端 OpenAI 兼容接口（OpenAI / **Grok (xAI)** / DeepSeek / Kimi / 智谱 / 通义 / 自定义），支持从 `/v1/models` 一键拉取本地模型列表，兼容思考模式（`reasoning_content`）。
- **统一零依赖本地桥接（`cortexa-bridge`）**：仓库内置单一统一桥接 [`bridge/cortexa-bridge`](./bridge/cortexa-bridge)（内置 MCP Server 暴露全部浏览器工具），原生支持 **Claude Code CLI**、**Codex CLI**、**Grok** 与 **DeepSeek**。
- **全插件中英双语（i18n）**：完整接入 Chrome `_locales` 与前端实时语言切换（跟随浏览器 / 简体中文 / English），侧边栏与独立设置页双向实时同步。
- **外部 Agent 一键配置本地桥接**：设置页内置桥接下载入口与可复制提示词，直接发给 Claude Code / Codex / Cursor 等本地智能体即可自动下载、注册、启动并回传桥地址与 Token。
- **极简流畅交互体验**：流式渐变输出与状态微光指示、轻量代码语法高亮与一键复制、时间线式工具执行流、浅色 / 深色双主题、居中双栏独立设置页，零内容脚本侵入。

---

## 快速安装（无需编译，开箱即用）

> 要求：Chrome / Edge **120 及以上**。普通用户无需安装 Node.js。

### 方式一：从 Release 下载（推荐）
1. 前往 [Releases](https://github.com/icecliffs/cortexa/releases) 下载最新的 `cortexa-0.0.1.zip` 并解压。
2. 打开 `chrome://extensions`（Edge 打开 `edge://extensions`），打开右上角 **开发者模式**。
3. 点击 **加载已解压的扩展程序**，选中解压出来的 `cortexa/` 目录即可使用。

### 方式二：直接 Clone 本仓库
```bash
git clone https://github.com/icecliffs/cortexa.git
```
打开 `chrome://extensions` → 开启 **开发者模式** → 点击 **加载已解压的扩展程序** → 选中仓库里的 **`extension/`** 目录即可。

---

## 配置模型

点击工具栏 Cortexa 图标打开侧边栏，再点击右上角设置按钮打开独立设置页：

### 1. 本地模型（Ollama / LM Studio / vLLM）
1. 点击 **「+ 新增模型」**，类型选择 **Ollama**（默认 `http://127.0.0.1:11434/v1`）或 **LM Studio**（默认 `http://127.0.0.1:1234/v1`）。
2. 点击模型名称右侧的 **「拉取模型」**，自动读取本机已加载的模型列表，点选即可填入。
3. 本地模型 **API Key 留空**，点 **「测试连接」** 验证通过后点 **「添加并使用」**。
4. 可重复添加多个本地或云端模型，在侧边栏输入框左下角随时一键切换。

### 2. 云端 API（DeepSeek / OpenAI / Kimi / 智谱 / 通义等）
1. 选择对应预设或「自定义接口」，填写 Base URL、模型名与 API Key（密钥仅保存在本机浏览器 `chrome.storage.local`）。
2. 完美支持 DeepSeek 深度思考（`deepseek-reasoner`）等推理模型的工具调用循环。

### 3. 可选：统一本地桥接（Claude Code / Codex CLI / Grok / DeepSeek）

在 Cortexa 设置页 → **执行后端** 切到 **本地桥接**，可直接下载 `cortexa-bridge-0.0.1.zip` 或一键复制内置提示词发给你的 Claude Code / Codex / Cursor，由它自动完成安装启动并返回桥地址与 Token；也可手动启动：

```bash
# 启动统一本地桥接（默认监听 http://127.0.0.1:7356，自动探测 claude / codex / XAI_API_KEY / DEEPSEEK_API_KEY）
npm run bridge
```

将控制台打印的 **Bridge URL** 与 **Bridge Token** 粘贴回设置页，点 **「测试连接」** → **「读取模型」** → **「保存并启用」** 即可。

---

## 开发与打包

仅在修改 `src/sidepanel/` 下的 React 源码或制作发行包时需要 Node.js（≥ 20）：

```bash
npm install
npm run build:ui     # 重新编译 extension/sidepanel/app.bundle.js
npm test             # 运行全部单元测试
npm run pack:min     # 构建并生成 release/cortexa-0.0.1.zip 与 release/cortexa-bridge-0.0.1.zip
```

---

## 致谢与许可

- 本项目最初在开源项目 [MAPUS](https://github.com/icecliffs/MAPUS) 的浏览器控制与智能体能力基础上重构而来。
- 基于 [MIT License](./LICENSE) 开源。
