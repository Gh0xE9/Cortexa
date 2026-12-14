export function appVersion() {
  try {
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getManifest === 'function') {
      const v = chrome.runtime.getManifest().version;
      if (v) return v;
    }
  } catch (_) { }
  return '0.0.2';
}

export const BRIDGE_URLS = {
  repo: 'https://github.com/icecliffs/cortexa',
  releases: 'https://github.com/icecliffs/cortexa/releases',
  get bridgeZip() {
    return `https://github.com/icecliffs/cortexa/releases/latest/download/cortexa-bridge-${appVersion()}.zip`;
  }
};

export const MESSAGES = {
  zh: {
    'app.settingsTitle': 'Cortexa · 设置',
    'header.newChat': '新建对话',
    'header.history': '历史会话',
    'header.settings': '设置（在新标签页打开）',
    'header.theme.auto': '主题：跟随系统',
    'header.theme.dark': '主题：深色',
    'header.theme.light': '主题：浅色',

    'empty.title.ready': '今天想让 Cortexa 做什么？',
    'empty.title.setup': '先配置你的模型',
    'empty.desc.ready': '跨标签页通用 · 实时操控 {host} 完成总结、提取、点击填表与截图分析。',
    'empty.desc.fallbackHost': '当前浏览器',
    'empty.desc.setup': '支持本地模型（Ollama / LM Studio）、Claude Code / Codex / Grok 本地桥及云端 API，密钥仅保存在本机。',
    'empty.recent': '最近会话',
    'empty.emptySession': '（空会话）',
    'empty.openSettings': '打开模型设置',
    'empty.bento.summary.tag': '速览',
    'empty.bento.summary.text': '总结当前网页的核心内容与要点',
    'empty.bento.extract.tag': '提取',
    'empty.bento.extract.text': '提取当前页面关键数据并整理成表格',
    'empty.bento.act.tag': '操控',
    'empty.bento.act.text': '查看页面交互元素，帮我执行下一步操作',
    'empty.bento.vision.tag': '视觉',
    'empty.bento.vision.text': '给当前页面截一张图并分析页面布局',
    'scroll.bottom': '回到底部',

    'composer.queueAria': '待发送队列',
    'composer.queueTitle': '队列中 · {count} 条待发送',
    'composer.clear': '清空',
    'composer.cutIn': '插队',
    'composer.cutInTip': '中止当前生成并立即插队发送此条',
    'composer.removeQueued': '移出队列',
    'composer.thinking.harness': '正在思考与操作浏览器…',
    'composer.thinking.step': '第 {index} / {total} 步 · 执行中',
    'composer.thinking.connecting': '正在连接…',
    'composer.exhausted': '已达到 {budget} 步上限 · ',
    'composer.continue': '继续执行',
    'composer.notConfigured': '未配置模型 · ',
    'composer.goSettings': '前往设置',
    'composer.hint.send': '发送',
    'composer.hint.newline': '换行',
    'composer.hint.queue': '排队',
    'composer.hint.cutIn': '插队',
    'composer.placeholder.unready': '请先在设置中配置模型接口…',
    'composer.placeholder.streaming': '继续输入下一条指令（Enter 排队，Ctrl+Enter 插队，Esc 停止）…',
    'composer.placeholder.idle': '向 Cortexa 下达指令，查看或操控当前浏览器…',
    'composer.loading': '加载中…',
    'composer.bridgeLabel': '本地桥接',
    'composer.configureModel': '配置模型',
    'composer.switchModelTip': '切换模型或前往设置',
    'composer.menu.configured': '已配置的模型',
    'composer.menu.bridge': '本地桥接',
    'composer.menu.bridgeDefault': '本地桥接（默认）',
    'composer.menu.presets': '快速切换预设',
    'composer.menu.customApi': '自定义接口',
    'composer.menu.local': '本地',
    'composer.menu.manage': '管理模型与桥接设置…',
    'composer.menu.manageSub': '本地模型 / Claude / Codex / Grok',
    'composer.context.on': '页面上下文',
    'composer.context.off': '上下文 关',
    'composer.context.tipOn': '已自动附带当前标签页 URL 与标题，点击关闭',
    'composer.context.tipOff': '未附带当前标签页信息，点击开启',
    'composer.btn.queue': '排队',
    'composer.btn.queueTip': '加入待发送队列（Enter）',
    'composer.btn.cutInTip': '中止当前生成并立即发送（Ctrl+Enter）',
    'composer.btn.stopTip': '停止当前生成（Esc）',
    'composer.btn.sendTip': '发送（Enter）',

    'msg.editTip': '填入输入框重新编辑',
    'msg.copyPrompt': '复制指令',
    'msg.copyReply': '复制回复',
    'msg.copied': '已复制',
    'msg.copy': '复制',
    'msg.retry': '重试',
    'msg.collapse': '收起本轮回复',
    'msg.folded': '（已折叠）',
    'msg.browserLog': '浏览器操作记录',
    'msg.actions': '{count} 动作',
    'msg.chars': '{count} 字',
    'msg.runningTool': '正在执行浏览器操作…',
    'msg.generating': '正在生成…',
    'msg.stopped': '已停止生成',

    'reasoning.live': '思考中…',
    'reasoning.step': '思考过程 · 第 {step} 步',
    'reasoning.done': '已思考',

    'tool.expandShot': '展开截图',
    'tool.shotAlt': '页面截图',
    'tool.args': '参数',
    'tool.output': '输出',

    'md.image': '图片',
    'md.imageLabel': '图片：{label}',

    'drawer.title': '历史会话',
    'drawer.close': '关闭',
    'drawer.all': '全部会话',
    'drawer.site': '当前站点',
    'drawer.msgCount': '{count} 条消息',
    'drawer.deleteTip': '删除会话',
    'drawer.emptySite': '当前站点暂无对话记录',
    'drawer.emptyAll': '暂无任何对话记录',

    'settings.back': '返回对话',
    'settings.title': '设置',
    'settings.sub': 'v{version} · 设置',
    'settings.synced': '已与侧边栏实时同步',
    'settings.sec.model': '模型与接口',
    'settings.sec.modelDesc': '管理多个本地模型（Ollama / LM Studio / vLLM）、云端 API 与本地桥接',
    'settings.sec.prompt': '系统提示词',
    'settings.sec.promptDesc': '自定义智能体的角色与浏览器操作偏好',
    'settings.sec.appearance': '外观与语言',
    'settings.sec.appearanceDesc': '界面语言、主题模式与消息折叠策略',
    'settings.sec.data': '数据与关于',
    'settings.sec.dataDesc': '管理本地对话记录与扩展信息',

    'settings.backend': '执行后端',
    'settings.backend.builtin': '本地 / 云端模型',
    'settings.backend.bridge': '本地桥接 (Claude / Codex / Grok / DeepSeek)',
    'settings.profiles.title': '已配置的模型（{count}）',
    'settings.profiles.add': '新增模型',
    'settings.profiles.active': '使用中',
    'settings.profiles.use': '使用',
    'settings.profiles.edit': '编辑',
    'settings.profiles.delete': '删除',
    'settings.profiles.confirmDelete': '确定删除模型配置「{name}」吗？',

    'settings.editor.edit': '编辑模型 · {name}',
    'settings.editor.add': '添加新模型',
    'settings.editor.provider': '类型 / 预设',
    'settings.editor.name': '显示名称',
    'settings.editor.namePh': '如：本地 Qwen2.5 / LM Studio',
    'settings.editor.baseUrl': '接口地址 (Base URL)',
    'settings.editor.model': '模型名称 (Model ID)',
    'settings.editor.fetch': '拉取模型',
    'settings.editor.apiKey': 'API Key（本地模型可留空）',
    'settings.editor.keySaved': '已保存 {hint}（留空保持不变）',
    'settings.editor.keyLocal': '本地 Ollama / LM Studio 无需填写',
    'settings.editor.temp': 'Temperature',
    'settings.editor.maxTokens': '最大输出 Tokens',
    'settings.editor.saveUse': '保存并使用',
    'settings.editor.addUse': '添加并使用',
    'settings.editor.addOnly': '仅添加到列表',
    'settings.editor.test': '测试连接',
    'settings.editor.cancel': '取消',
    'settings.editor.selectPh': '请选择',

    'settings.strategy.title': '智能体执行策略',
    'settings.strategy.budget': '单轮自主操作上限（到达上限可一键继续）',
    'settings.strategy.light': '轻量',
    'settings.strategy.lightSub': '15 步 · 快速问答',
    'settings.strategy.std': '标准',
    'settings.strategy.stdSub': '40 步 · 日常推荐',
    'settings.strategy.deep': '深度',
    'settings.strategy.deepSub': '80 步 · 复杂操作',
    'settings.strategy.long': '长程',
    'settings.strategy.longSub': '150 步 · 批量自动',
    'settings.strategy.steps': '{count} 步',
    'settings.strategy.streaming': '流式输出',
    'settings.strategy.streamingSub': '实时逐字渐变显示模型思考与回复',
    'settings.strategy.autoContext': '自动附带当前页面上下文',
    'settings.strategy.autoContextSub': '发送消息时自动提供当前标签页 URL 与标题',

    'settings.bridge.guideLabel': '一键由外部 Agent 自动安装并注册桥接',
    'settings.bridge.guideDesc': '先下载统一桥接包 cortexa-bridge，或直接复制下方提示词发给你的 Claude Code / Codex / Cursor 等本地智能体，它会自动完成下载、安装、注册与启动，并在最后返回桥地址和 Token。',
    'settings.bridge.downloadZip': '下载 cortexa-bridge 压缩包',
    'settings.bridge.openReleases': '前往 GitHub Releases',
    'settings.bridge.promptTitle': '发送给外部 Agent 的自动配置提示词',
    'settings.bridge.copyPrompt': '复制提示词',
    'settings.bridge.promptCopied': '已复制提示词，粘贴给你的 Claude / Codex 即可',
    'settings.bridge.connLabel': '填入 Agent 返回的桥地址与 Token',
    'settings.bridge.url': '桥地址（默认 http://127.0.0.1:7356）',
    'settings.bridge.token': '桥 Token',
    'settings.bridge.tokenPh': '粘贴 Agent 输出的 Token',
    'settings.bridge.provider': '服务商 (Provider)',
    'settings.bridge.model': '模型 (Model)',
    'settings.bridge.default': '默认',
    'settings.bridge.ready': '可用',
    'settings.bridge.notDetected': '未检测到',
    'settings.bridge.saveEnable': '保存并启用',
    'settings.bridge.readModels': '读取模型',

    'settings.prompt.ph': '留空则使用 Cortexa 默认提示词',
    'settings.prompt.hint': '自定义智能体的角色与行为偏好，留空使用内置默认提示词。',
    'settings.prompt.save': '保存提示词',
    'settings.prompt.reset': '恢复默认',

    'settings.appearance.lang': '界面语言',
    'settings.appearance.langAuto': '跟随浏览器',
    'settings.appearance.langZh': '简体中文',
    'settings.appearance.langEn': 'English',
    'settings.appearance.theme': '主题模式',
    'settings.appearance.themeAuto': '跟随系统',
    'settings.appearance.themeDark': '深色',
    'settings.appearance.themeLight': '浅色',
    'settings.appearance.collapse': '工具与长回复折叠策略',
    'settings.appearance.collapseAuto': '自动',
    'settings.appearance.collapseAll': '全部收起',
    'settings.appearance.collapseNone': '全部展开',

    'settings.data.label': '本地数据与关于',
    'settings.data.clearTitle': '清空本地对话记录',
    'settings.data.clearSub': '删除所有保存在本机浏览器中的历史会话，不影响模型配置',
    'settings.data.clearBtn': '清空会话',
    'settings.data.confirmClear': '确定清空全部本地会话记录吗？',
    'settings.data.about': 'Cortexa v{version} · Chrome Manifest V3 侧边栏智能体 · 所有配置与对话均仅保存在本机浏览器。',

    'note.fillUrlModel': '请先填写接口地址 (Base URL) 和模型名称',
    'note.fillUrl': '请先填写 Base URL',
    'note.testing': '正在测试连通性…',
    'note.connOk': '连接成功 · {model}',
    'note.connErr': '连接失败，请确认本地服务已启动或密钥正确',
    'note.fetching': '正在从接口拉取可用模型…',
    'note.fetched': '发现 {count} 个可用模型，点击下方标签即可填入',
    'note.fetchEmpty': '未发现可用模型，请手动输入模型名',
    'note.bridgeSaved': '本地桥接配置已保存',
    'note.bridgeTesting': '正在测试本地桥连通性…',
    'note.bridgeOk': '已连上本地桥（{tools} 个浏览器工具）',
    'note.bridgeErr': '连接失败',
    'note.providersLoaded': '已读取 {count} 个服务商',
    'note.readErr': '读取失败',

    'toast.copied': '已复制',
    'toast.copyFailed': '复制失败',
    'toast.configSaveErr': '配置保存失败',
    'toast.profileSaveErr': '模型保存失败',
    'toast.profileUpdated': '模型配置已更新',
    'toast.profileAdded': '已添加模型',
    'toast.switchErr': '切换模型失败',
    'toast.switched': '已切换到 {name}',
    'toast.selectedModel': '所选模型',
    'toast.deleteErr': '删除失败',
    'toast.profileDeleted': '已删除模型配置',
    'toast.sessionOpenErr': '会话打开失败',
    'toast.sessionsCleared': '已清空全部本地会话',
    'toast.configureFirst': '请先在设置中配置模型',
    'toast.roundsSet': '单轮上限已设为 {count} 步',
    'toast.streamingOn': '已开启流式输出',
    'toast.streamingOff': '已关闭流式输出',
    'toast.contextOn': '已开启页面上下文',
    'toast.contextOff': '已关闭页面上下文',
    'toast.promptSaved': '系统提示词已保存',
    'toast.bridgeEnabled': '已切换到本地桥接',

    'err.disconnected': '与后台的连接中断，请重试',
    'err.connectFailed': '无法连接后台：{msg}',
    'err.sendFailed': '发送失败：{msg}',
    'err.modelFailed': '模型调用失败',
    'agent.continuePrompt': '继续：接着上面已经拿到的观察往下做，别重复做过的动作，直接推进剩余步骤。',

    'time.justNow': '刚刚',
    'time.minAgo': '{n} 分钟前',
    'time.hourAgo': '{n} 小时前',
    'time.dayAgo': '{n} 天前',

    'err.noResponse': '后台无响应',
    'msg.tokens': '{n} tok',
    'md.code': '代码',
    'kbd.cutIn': 'Ctrl+Enter',
    'kbd.cutInMac': '⌘+Enter',

    'queue.paused': '队列已暂停 · {count} 条待发送',
    'queue.sendNext': '发送下一条',

    'confirm.title': '需要你确认的操作',
    'confirm.allow': '允许',
    'confirm.deny': '拒绝',
    'confirm.args': '参数',

    'settings.strategy.confirmRisky': '高风险操作前先征得我同意',
    'settings.strategy.confirmRiskySub': '执行脚本、上传文件、跨域请求、读写 Cookie、关闭标签页等操作前弹出确认',
    'toast.confirmOn': '已开启高风险操作确认',
    'toast.confirmOff': '已关闭高风险操作确认',
    'settings.bridge.empty': '桥接当前没有可用的后端，请安装 Claude Code / Codex CLI 或设置 XAI_API_KEY / DEEPSEEK_API_KEY 后重试',
    'settings.bridge.auto': '自动（优先可用后端）',

    'provider.ollama': 'Ollama',
    'provider.lmstudio': 'LM Studio',
    'provider.local': 'vLLM / 本地兼容',
    'provider.openai': 'OpenAI',
    'provider.grok': 'Grok (xAI)',
    'provider.deepseek': 'DeepSeek',
    'provider.kimi': 'Kimi (Moonshot)',
    'provider.zhipu': '智谱 GLM',
    'provider.qwen': '通义千问',
    'provider.custom': '自定义接口'
  },
  en: {
    'app.settingsTitle': 'Cortexa · Settings',
    'header.newChat': 'New chat',
    'header.history': 'History',
    'header.settings': 'Settings (opens in new tab)',
    'header.theme.auto': 'Theme: System',
    'header.theme.dark': 'Theme: Dark',
    'header.theme.light': 'Theme: Light',

    'empty.title.ready': 'What would you like Cortexa to do?',
    'empty.title.setup': 'Configure your model',
    'empty.desc.ready': 'Works across every tab · Control {host} to summarize, extract tables, click, fill forms, and analyze screenshots.',
    'empty.desc.fallbackHost': 'your browser',
    'empty.desc.setup': 'Supports local models (Ollama / LM Studio), local bridges (Claude Code / Codex / Grok), and cloud APIs. Keys stay local.',
    'empty.recent': 'Recent threads',
    'empty.emptySession': '(Empty thread)',
    'empty.openSettings': 'Open model settings',
    'empty.bento.summary.tag': 'Summary',
    'empty.bento.summary.text': 'Summarize the key points of this page',
    'empty.bento.extract.tag': 'Extract',
    'empty.bento.extract.text': 'Extract structured data from this page into a table',
    'empty.bento.act.tag': 'Automate',
    'empty.bento.act.text': 'Inspect interactive elements and help me take the next step',
    'empty.bento.vision.tag': 'Vision',
    'empty.bento.vision.text': 'Capture a screenshot and analyze the page layout',
    'scroll.bottom': 'Back to bottom',

    'composer.queueAria': 'Queued messages',
    'composer.queueTitle': 'Queued · {count} pending',
    'composer.clear': 'Clear',
    'composer.cutIn': 'Prioritize',
    'composer.cutInTip': 'Abort current run and send this message immediately',
    'composer.removeQueued': 'Remove from queue',
    'composer.thinking.harness': 'Thinking and operating browser…',
    'composer.thinking.step': 'Step {index} / {total} · Running',
    'composer.thinking.connecting': 'Connecting…',
    'composer.exhausted': 'Reached {budget}-step limit · ',
    'composer.continue': 'Continue',
    'composer.notConfigured': 'No model configured · ',
    'composer.goSettings': 'Open settings',
    'composer.hint.send': 'Send',
    'composer.hint.newline': 'New line',
    'composer.hint.queue': 'Queue',
    'composer.hint.cutIn': 'Prioritize',
    'composer.placeholder.unready': 'Configure a model endpoint in Settings first…',
    'composer.placeholder.streaming': 'Queue next instruction (Enter to queue, Ctrl+Enter to prioritize, Esc to stop)…',
    'composer.placeholder.idle': 'Ask Cortexa to inspect or automate the current browser…',
    'composer.loading': 'Loading…',
    'composer.bridgeLabel': 'Local Bridge',
    'composer.configureModel': 'Configure model',
    'composer.switchModelTip': 'Switch model or open settings',
    'composer.menu.configured': 'Configured models',
    'composer.menu.bridge': 'Local Bridge',
    'composer.menu.bridgeDefault': 'Local Bridge (Default)',
    'composer.menu.presets': 'Quick presets',
    'composer.menu.customApi': 'Custom endpoint',
    'composer.menu.local': 'Local',
    'composer.menu.manage': 'Manage models & bridge…',
    'composer.menu.manageSub': 'Local models / Claude / Codex / Grok',
    'composer.context.on': 'Page context',
    'composer.context.off': 'Context off',
    'composer.context.tipOn': 'Automatically attaching active tab URL and title. Click to disable.',
    'composer.context.tipOff': 'Active tab context is off. Click to enable.',
    'composer.btn.queue': 'Queue',
    'composer.btn.queueTip': 'Add to queue (Enter)',
    'composer.btn.cutInTip': 'Abort current run and send now (Ctrl+Enter)',
    'composer.btn.stopTip': 'Stop generation (Esc)',
    'composer.btn.sendTip': 'Send (Enter)',

    'msg.editTip': 'Load into composer to edit',
    'msg.copyPrompt': 'Copy prompt',
    'msg.copyReply': 'Copy reply',
    'msg.copied': 'Copied',
    'msg.copy': 'Copy',
    'msg.retry': 'Retry',
    'msg.collapse': 'Collapse turn',
    'msg.folded': '(Collapsed)',
    'msg.browserLog': 'Browser action log',
    'msg.actions': '{count} actions',
    'msg.chars': '{count} chars',
    'msg.runningTool': 'Running browser action…',
    'msg.generating': 'Generating…',
    'msg.stopped': 'Generation stopped',

    'reasoning.live': 'Thinking…',
    'reasoning.step': 'Reasoning · Step {step}',
    'reasoning.done': 'Thought',

    'tool.expandShot': 'Expand screenshot',
    'tool.shotAlt': 'Page screenshot',
    'tool.args': 'Arguments',
    'tool.output': 'Output',

    'md.image': 'Image',
    'md.imageLabel': 'Image: {label}',

    'drawer.title': 'History',
    'drawer.close': 'Close',
    'drawer.all': 'All threads',
    'drawer.site': 'This site',
    'drawer.msgCount': '{count} messages',
    'drawer.deleteTip': 'Delete thread',
    'drawer.emptySite': 'No threads on this site yet',
    'drawer.emptyAll': 'No threads yet',

    'settings.back': 'Back to chat',
    'settings.title': 'Settings',
    'settings.sub': 'v{version} · Settings',
    'settings.synced': 'Live synced with side panel',
    'settings.sec.model': 'Models & Endpoints',
    'settings.sec.modelDesc': 'Manage local models (Ollama / LM Studio / vLLM), cloud APIs, and local bridges',
    'settings.sec.prompt': 'System Prompt',
    'settings.sec.promptDesc': 'Customize the agent persona and browser automation preferences',
    'settings.sec.appearance': 'Appearance & Language',
    'settings.sec.appearanceDesc': 'Interface language, theme mode, and collapse behavior',
    'settings.sec.data': 'Data & About',
    'settings.sec.dataDesc': 'Manage local conversation history and extension info',

    'settings.backend': 'Execution Backend',
    'settings.backend.builtin': 'Local / Cloud Models',
    'settings.backend.bridge': 'Local Bridge (Claude / Codex / Grok / DeepSeek)',
    'settings.profiles.title': 'Configured Models ({count})',
    'settings.profiles.add': 'Add Model',
    'settings.profiles.active': 'Active',
    'settings.profiles.use': 'Use',
    'settings.profiles.edit': 'Edit',
    'settings.profiles.delete': 'Delete',
    'settings.profiles.confirmDelete': 'Delete model profile "{name}"?',

    'settings.editor.edit': 'Edit Model · {name}',
    'settings.editor.add': 'Add New Model',
    'settings.editor.provider': 'Provider / Preset',
    'settings.editor.name': 'Display Name',
    'settings.editor.namePh': 'e.g. Local Qwen2.5 / LM Studio',
    'settings.editor.baseUrl': 'Base URL',
    'settings.editor.model': 'Model ID',
    'settings.editor.fetch': 'Fetch Models',
    'settings.editor.apiKey': 'API Key (optional for local)',
    'settings.editor.keySaved': 'Saved {hint} (leave blank to keep)',
    'settings.editor.keyLocal': 'Not required for Ollama / LM Studio',
    'settings.editor.temp': 'Temperature',
    'settings.editor.maxTokens': 'Max Output Tokens',
    'settings.editor.saveUse': 'Save & Use',
    'settings.editor.addUse': 'Add & Use',
    'settings.editor.addOnly': 'Add Only',
    'settings.editor.test': 'Test Connection',
    'settings.editor.cancel': 'Cancel',
    'settings.editor.selectPh': 'Select',

    'settings.strategy.title': 'Agent Execution Policy',
    'settings.strategy.budget': 'Max autonomous tool steps per turn (one-click continue on limit)',
    'settings.strategy.light': 'Light',
    'settings.strategy.lightSub': '15 steps · Quick Q&A',
    'settings.strategy.std': 'Standard',
    'settings.strategy.stdSub': '40 steps · Recommended',
    'settings.strategy.deep': 'Deep',
    'settings.strategy.deepSub': '80 steps · Complex flows',
    'settings.strategy.long': 'Extended',
    'settings.strategy.longSub': '150 steps · Batch tasks',
    'settings.strategy.steps': '{count} steps',
    'settings.strategy.streaming': 'Streaming output',
    'settings.strategy.streamingSub': 'Smooth gradient reveal for reasoning and replies',
    'settings.strategy.autoContext': 'Attach active page context',
    'settings.strategy.autoContextSub': 'Include current tab URL and title with each message',

    'settings.bridge.guideLabel': 'Auto-Setup via Your Local Agent',
    'settings.bridge.guideDesc': 'Download the unified cortexa-bridge package or copy the prompt below into your local agent (Claude Code, Codex CLI, Cursor, etc.). It will install, register, start the bridge, and return the Bridge URL and Token.',
    'settings.bridge.downloadZip': 'Download cortexa-bridge ZIP',
    'settings.bridge.openReleases': 'GitHub Releases',
    'settings.bridge.promptTitle': 'Copyable Prompt for External Agent',
    'settings.bridge.copyPrompt': 'Copy Prompt',
    'settings.bridge.promptCopied': 'Prompt copied — paste it into Claude Code / Codex',
    'settings.bridge.connLabel': 'Enter Bridge URL & Token Returned by Agent',
    'settings.bridge.url': 'Bridge URL (default http://127.0.0.1:7356)',
    'settings.bridge.token': 'Bridge Token',
    'settings.bridge.tokenPh': 'Paste the token printed by your agent',
    'settings.bridge.provider': 'Provider',
    'settings.bridge.model': 'Model',
    'settings.bridge.default': 'Default',
    'settings.bridge.ready': 'Ready',
    'settings.bridge.notDetected': 'Not detected',
    'settings.bridge.saveEnable': 'Save & Enable',
    'settings.bridge.readModels': 'Fetch Models',

    'settings.prompt.ph': 'Leave blank to use Cortexa default system prompt',
    'settings.prompt.hint': 'Customize the agent role and behavior. Leave empty to use built-in defaults.',
    'settings.prompt.save': 'Save Prompt',
    'settings.prompt.reset': 'Reset Default',

    'settings.appearance.lang': 'Interface Language',
    'settings.appearance.langAuto': 'Browser Default',
    'settings.appearance.langZh': '简体中文',
    'settings.appearance.langEn': 'English',
    'settings.appearance.theme': 'Theme Mode',
    'settings.appearance.themeAuto': 'System',
    'settings.appearance.themeDark': 'Dark',
    'settings.appearance.themeLight': 'Light',
    'settings.appearance.collapse': 'Tool & Long Reply Folding',
    'settings.appearance.collapseAuto': 'Auto',
    'settings.appearance.collapseAll': 'Collapse all',
    'settings.appearance.collapseNone': 'Expand all',

    'settings.data.label': 'Local Data & About',
    'settings.data.clearTitle': 'Clear local conversation history',
    'settings.data.clearSub': 'Deletes all saved threads in browser storage without affecting model profiles',
    'settings.data.clearBtn': 'Clear History',
    'settings.data.confirmClear': 'Delete all local conversation threads?',
    'settings.data.about': 'Cortexa v{version} · Chrome Manifest V3 side-panel agent · All settings and threads stay local.',

    'note.fillUrlModel': 'Please enter both Base URL and Model ID',
    'note.fillUrl': 'Please enter Base URL first',
    'note.testing': 'Testing connection…',
    'note.connOk': 'Connected · {model}',
    'note.connErr': 'Connection failed. Verify the local service is running or check your API key.',
    'note.fetching': 'Fetching available models…',
    'note.fetched': 'Found {count} models. Click a chip below to select.',
    'note.fetchEmpty': 'No models discovered. Please enter Model ID manually.',
    'note.bridgeSaved': 'Local bridge configuration saved',
    'note.bridgeTesting': 'Testing local bridge connection…',
    'note.bridgeOk': 'Bridge connected ({tools} browser tools)',
    'note.bridgeErr': 'Connection failed',
    'note.providersLoaded': 'Loaded {count} providers',
    'note.readErr': 'Failed to load',

    'toast.copied': 'Copied',
    'toast.copyFailed': 'Copy failed',
    'toast.configSaveErr': 'Failed to save configuration',
    'toast.profileSaveErr': 'Failed to save model',
    'toast.profileUpdated': 'Model profile updated',
    'toast.profileAdded': 'Model added',
    'toast.switchErr': 'Failed to switch model',
    'toast.switched': 'Switched to {name}',
    'toast.selectedModel': 'selected model',
    'toast.deleteErr': 'Failed to delete',
    'toast.profileDeleted': 'Model profile deleted',
    'toast.sessionOpenErr': 'Failed to open thread',
    'toast.sessionsCleared': 'All local threads cleared',
    'toast.configureFirst': 'Please configure a model in Settings first',
    'toast.roundsSet': 'Max tool steps set to {count}',
    'toast.streamingOn': 'Streaming output enabled',
    'toast.streamingOff': 'Streaming output disabled',
    'toast.contextOn': 'Page context enabled',
    'toast.contextOff': 'Page context disabled',
    'toast.promptSaved': 'System prompt saved',
    'toast.bridgeEnabled': 'Switched to Local Bridge',

    'err.disconnected': 'Background connection lost. Please retry.',
    'err.connectFailed': 'Unable to connect to background: {msg}',
    'err.sendFailed': 'Send failed: {msg}',
    'err.modelFailed': 'Model request failed',
    'agent.continuePrompt': 'Continue from the observations already collected. Do not repeat completed actions; proceed with the remaining steps.',

    'time.justNow': 'Just now',
    'time.minAgo': '{n}m ago',
    'time.hourAgo': '{n}h ago',
    'time.dayAgo': '{n}d ago',

    'err.noResponse': 'No response from background',
    'msg.tokens': '{n} tok',
    'md.code': 'code',
    'kbd.cutIn': 'Ctrl+Enter',
    'kbd.cutInMac': '⌘+Enter',

    'queue.paused': 'Queue paused · {count} pending',
    'queue.sendNext': 'Send next',

    'confirm.title': 'Action needs your approval',
    'confirm.allow': 'Allow',
    'confirm.deny': 'Deny',
    'confirm.args': 'Arguments',

    'settings.strategy.confirmRisky': 'Ask before risky actions',
    'settings.strategy.confirmRiskySub': 'Confirm before running scripts, uploading files, cross-origin requests, reading or writing cookies, or closing tabs',
    'toast.confirmOn': 'Risky action confirmation enabled',
    'toast.confirmOff': 'Risky action confirmation disabled',
    'settings.bridge.empty': 'No backend is available on this bridge. Install Claude Code / Codex CLI or set XAI_API_KEY / DEEPSEEK_API_KEY, then retry.',
    'settings.bridge.auto': 'Auto (first available backend)',

    'provider.ollama': 'Ollama',
    'provider.lmstudio': 'LM Studio',
    'provider.local': 'vLLM / Local compatible',
    'provider.openai': 'OpenAI',
    'provider.grok': 'Grok (xAI)',
    'provider.deepseek': 'DeepSeek',
    'provider.kimi': 'Kimi (Moonshot)',
    'provider.zhipu': 'Zhipu GLM',
    'provider.qwen': 'Qwen (Tongyi)',
    'provider.custom': 'Custom endpoint'
  }
};

export function detectBrowserLocale() {
  try {
    if (typeof chrome !== 'undefined' && chrome.i18n && typeof chrome.i18n.getUILanguage === 'function') {
      const ui = String(chrome.i18n.getUILanguage() || '').toLowerCase();
      if (ui.startsWith('zh')) return 'zh';
      if (ui) return 'en';
    }
  } catch (_) { }
  try {
    const nav = String((typeof navigator !== 'undefined' && (navigator.language || (navigator.languages && navigator.languages[0]))) || '').toLowerCase();
    if (nav.startsWith('zh')) return 'zh';
  } catch (_) { }
  return 'en';
}

export function resolveLocale(pref = 'auto') {
  if (pref === 'zh' || pref === 'en') return pref;
  return detectBrowserLocale();
}

export function applyLocale(pref = 'auto') {
  const locale = resolveLocale(pref);
  try {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en';
    }
  } catch (_) { }
  return locale;
}

export function t(pref, key, params) {
  const locale = resolveLocale(pref);
  const dict = MESSAGES[locale] || MESSAGES.en;
  let value = dict[key];
  if (value === undefined) value = MESSAGES.en[key];
  if (value === undefined) return key;
  if (params && typeof params === 'object') {
    value = value.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? String(params[k]) : ''));
  }
  return value;
}

export function providerLabel(pref, provider) {
  if (!provider) return '';
  const key = `provider.${provider.id}`;
  const locale = resolveLocale(pref);
  const dict = MESSAGES[locale] || MESSAGES.en;
  if (dict[key]) return dict[key];
  return String(provider.label || provider.id || '').replace(/\s*\(本地\)\s*$/, '');
}

export function buildBridgePrompt(pref = 'auto') {
  const locale = resolveLocale(pref);
  if (locale === 'zh') {
    return [
      '请帮我在本机下载、注册并启动 Cortexa 统一本地桥接（cortexa-bridge，支持 Claude Code / Codex CLI / Grok / DeepSeek）：',
      `1. 从 ${BRIDGE_URLS.releases} 下载最新的 cortexa-bridge-${appVersion()}.zip 并解压到合适目录（或克隆 ${BRIDGE_URLS.repo} 使用其中的 bridge/cortexa-bridge 目录）。`,
      '2. 检查 Node.js >= 20，自动探测本机可用的后端（claude CLI、codex CLI 或环境变量 XAI_API_KEY / DEEPSEEK_API_KEY），确认零依赖直接运行。',
      '3. 在后台启动桥接服务（node index.mjs，默认监听 http://127.0.0.1:7356），确认内置 MCP Server 已就绪且 GET /v1/health 返回 ok。',
      '4. 完成后，请严格按以下两行格式输出连接信息，让我直接复制到 Cortexa 设置页即可使用：',
      '桥地址: <完整 URL>',
      '桥 Token: <服务打印的 Bearer Token>'
    ].join('\n');
  }

  return [
    'Please download, register, and start the Cortexa Unified Local Bridge (cortexa-bridge for Claude Code / Codex CLI / Grok / DeepSeek) on this machine:',
    `1. Download cortexa-bridge-${appVersion()}.zip from ${BRIDGE_URLS.releases} and unpack it (or clone ${BRIDGE_URLS.repo} and use bridge/cortexa-bridge).`,
    '2. Verify Node.js >= 20 and detect available local backends (claude CLI, codex CLI, XAI_API_KEY, or DEEPSEEK_API_KEY). Zero npm dependencies are required.',
    '3. Start the bridge server in the background (node index.mjs, default http://127.0.0.1:7356) and confirm GET /v1/health returns ok with the built-in MCP browser tools ready.',
    '4. When finished, output ONLY the following two lines so I can paste them directly into Cortexa Settings:',
    'Bridge URL: <full URL>',
    'Bridge Token: <printed bearer token>'
  ].join('\n');
}
