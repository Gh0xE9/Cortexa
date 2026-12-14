export const BROWSER_TOOLS = [
  {
    name: 'page_context',
    description: '获取当前标签页的基本上下文（URL、标题、域名与是否可操作）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'page_text',
    description: '读取当前页面可见文本（已剔除 script/style）。',
    inputSchema: {
      type: 'object',
      properties: { maxChars: { type: 'number', description: '最大字符数，默认 4000' } },
      additionalProperties: false
    }
  },
  {
    name: 'dom_query',
    description: '使用 CSS 选择器查询页面元素，返回数量、文本与属性。',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS 选择器' },
        limit: { type: 'number', description: '最多返回条数，默认 20' },
        attributes: { type: 'array', items: { type: 'string' }, description: '要读取的属性名' }
      },
      required: ['selector'],
      additionalProperties: false
    }
  },
  {
    name: 'page_storage',
    description: '读取页面的 localStorage、sessionStorage 或 Cookie。',
    inputSchema: {
      type: 'object',
      properties: {
        storage: { type: 'string', enum: ['local', 'session', 'cookie'] },
        includeValues: { type: 'boolean' },
        limit: { type: 'number' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_tabs',
    description: '列出、切换、新建、关闭浏览器标签页或断开调试器。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'activate', 'open', 'close', 'detach'] },
        targetTabId: { type: 'number' },
        url: { type: 'string' },
        active: { type: 'boolean' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'browser_navigate',
    description: '控制浏览器导航（goto / back / forward / reload）。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['goto', 'back', 'forward', 'reload'] },
        url: { type: 'string' },
        hard: { type: 'boolean' }
      },
      required: ['action'],
      additionalProperties: false
    }
  },
  {
    name: 'browser_snapshot',
    description: '获取页面交互元素结构快照（带 ref 编号，供 click/type/select 使用）。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '最大元素数，默认 80' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_click',
    description: '通过 ref 或 CSS 选择器真实点击页面元素。',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'browser_snapshot 返回的元素 ref' },
        selector: { type: 'string', description: 'CSS 选择器' },
        button: { type: 'string', enum: ['left', 'right', 'middle'] },
        double: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_type',
    description: '向输入框输入文本（支持清空后输入与回车提交）。',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string' },
        selector: { type: 'string' },
        text: { type: 'string' },
        clear: { type: 'boolean' },
        submit: { type: 'boolean' }
      },
      required: ['text'],
      additionalProperties: false
    }
  },
  {
    name: 'browser_key',
    description: '发送真实键盘按键（Enter / Escape / Tab / Backspace 等）。',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string' },
        modifiers: { type: 'array', items: { type: 'string' } }
      },
      required: ['key'],
      additionalProperties: false
    }
  },
  {
    name: 'browser_scroll',
    description: '滚动页面或将指定元素滚入视野。',
    inputSchema: {
      type: 'object',
      properties: {
        deltaY: { type: 'number' },
        deltaX: { type: 'number' },
        ref: { type: 'string' },
        selector: { type: 'string' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_hover',
    description: '将鼠标悬停在指定元素上。',
    inputSchema: {
      type: 'object',
      properties: { ref: { type: 'string' }, selector: { type: 'string' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_select',
    description: '选择下拉框 <select> 选项。',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string' },
        selector: { type: 'string' },
        value: { type: 'string' },
        label: { type: 'string' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_screenshot',
    description: '截取当前页面截图。',
    inputSchema: {
      type: 'object',
      properties: { fullPage: { type: 'boolean' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_network',
    description: '查看当前标签页的网络请求列表或单个响应体。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'body', 'clear'] },
        requestId: { type: 'string' },
        filter: { type: 'string' },
        limit: { type: 'number' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_console',
    description: '读取当前标签页的控制台日志与异常。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'clear'] },
        limit: { type: 'number' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_wait',
    description: '等待元素出现、文本出现或固定毫秒数。',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string' },
        text: { type: 'string' },
        ms: { type: 'number' },
        timeoutMs: { type: 'number' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_eval',
    description: '在页面主世界执行 JavaScript 表达式并返回序列化结果。',
    inputSchema: {
      type: 'object',
      properties: {
        expression: { type: 'string' },
        awaitPromise: { type: 'boolean' }
      },
      required: ['expression'],
      additionalProperties: false
    }
  },
  {
    name: 'probe_http',
    description: '携带浏览器 Cookie 从后台直接发起 HTTP 请求。',
    inputSchema: {
      type: 'object',
      properties: {
        method: { type: 'string' },
        path: { type: 'string' },
        headers: { type: 'object' },
        body: { type: 'string' }
      },
      additionalProperties: false
    }
  }
];

export function openAiToolSchema() {
  return BROWSER_TOOLS.map(t => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description,
      parameters: t.inputSchema
    }
  }));
}
