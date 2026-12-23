// Static fallback list of browser tools. The extension normally supplies its own
// tool list in POST /v1/turn; this list is only used when it does not.
//
// annotations 是 Codex 判断「是否需要询问用户批准」的唯一依据：
// 工具没有注解就会被当成可能破坏性的写操作，在 approval_policy=never 下被直接拒绝。
// 因此这份清单必须与扩展真正实现的工具严格一致（名称 + 注解）。
const TAB_ID_PARAM = { type: 'number', description: 'Target tab id (from browser_tabs list). Omit to use the current tab.' };

export const BROWSER_TOOLS = [
  {
    name: 'page_context',
    description: 'Get basic context of the active tab: URL, title, domain and whether it can be automated.',
    inputSchema: {
      type: 'object',
      properties: { tabId: { ...TAB_ID_PARAM } },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'dom_query',
    description: 'Query page elements with a CSS selector and return count, text and attributes.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        selector: { type: 'string', description: 'CSS selector' },
        limit: { type: 'number', description: 'Maximum number of results, default 20' },
        attributes: { type: 'array', items: { type: 'string' }, description: 'Attribute names to read' }
      },
      required: ['selector'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'page_text',
    description: 'Read the visible text of the current page (script/style removed).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        maxChars: { type: 'number', description: 'Maximum number of characters, default 4000' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'page_storage',
    description: 'Read localStorage, sessionStorage or cookies of the page.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        storage: { type: 'string', enum: ['local', 'session', 'cookie'] },
        includeValues: { type: 'boolean' },
        limit: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'collect_endpoints',
    description: 'Collect script URLs, stylesheet/resource links and page paths found in the page.',
    inputSchema: {
      type: 'object',
      properties: { tabId: { ...TAB_ID_PARAM } },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_snapshot',
    description: 'Get a snapshot of interactive page elements with ref ids (used by click/type/select).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        limit: { type: 'number', description: 'Maximum number of elements, default 80' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_network',
    description: 'List network requests of the active tab or read a single response body.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        action: { type: 'string', enum: ['list', 'body', 'clear'] },
        requestId: { type: 'string' },
        filter: { type: 'string' },
        keyword: { type: 'string', description: 'Filter by URL or method' },
        limit: { type: 'number' },
        includeBody: { type: 'boolean' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_console',
    description: 'Read console logs and exceptions of the active tab.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        action: { type: 'string', enum: ['list', 'clear'] },
        level: { type: 'string', description: 'all / error / warning / log' },
        limit: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_wait',
    description: 'Wait for an element, a piece of text, or a fixed number of milliseconds.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        selector: { type: 'string' },
        text: { type: 'string' },
        state: { type: 'string', enum: ['visible', 'hidden'] },
        networkIdle: { type: 'boolean' },
        idleMs: { type: 'number' },
        ms: { type: 'number' },
        timeoutMs: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_screenshot',
    description: 'Take a screenshot of the current page.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        fullPage: { type: 'boolean' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: 'browser_tabs',
    description: 'List, activate, open or close browser tabs, or detach the debugger.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        action: { type: 'string', enum: ['list', 'activate', 'open', 'close', 'detach'] },
        targetTabId: { type: 'number' },
        url: { type: 'string' },
        active: { type: 'boolean' }
      },
      required: ['action'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true }
  },
  {
    name: 'browser_navigate',
    description: 'Control browser navigation (goto / back / forward / reload).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        action: { type: 'string', enum: ['goto', 'back', 'forward', 'reload'] },
        url: { type: 'string' },
        hard: { type: 'boolean' },
        settleMs: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_click',
    description: 'Click a page element by ref or CSS selector.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        ref: { type: 'string', description: 'Element ref returned by browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector' },
        button: { type: 'string', enum: ['left', 'right', 'middle'] },
        double: { type: 'boolean' },
        clickCount: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_type',
    description: 'Type text into an input (optionally clear first and press Enter to submit).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        ref: { type: 'string' },
        selector: { type: 'string' },
        text: { type: 'string' },
        clear: { type: 'boolean' },
        submit: { type: 'boolean' }
      },
      required: ['text'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_key',
    description: 'Send a real keyboard key (Enter / Escape / Tab / Backspace, etc.).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        key: { type: 'string' },
        ref: { type: 'string' },
        selector: { type: 'string' },
        modifiers: { type: 'array', items: { type: 'string' } }
      },
      required: ['key'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_scroll',
    description: 'Scroll the page or scroll an element into view.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        to: { type: 'string', enum: ['top', 'bottom'] },
        deltaY: { type: 'number' },
        deltaX: { type: 'number' },
        x: { type: 'number' },
        y: { type: 'number' },
        ref: { type: 'string' },
        selector: { type: 'string' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: 'browser_hover',
    description: 'Hover the mouse over an element.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        ref: { type: 'string' },
        selector: { type: 'string' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: 'browser_select',
    description: 'Select an option in a <select> element.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        ref: { type: 'string' },
        selector: { type: 'string' },
        value: { type: 'string' },
        label: { type: 'string' }
      },
      required: ['value'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: 'browser_upload',
    description: 'Attach local files to a file input (absolute paths).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        ref: { type: 'string' },
        selector: { type: 'string' },
        files: { type: 'array', items: { type: 'string' }, description: 'Absolute local file paths' }
      },
      required: ['files'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_dialog',
    description: 'Handle alert / confirm / prompt dialogs (accept or dismiss policy).',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        policy: { type: 'string', enum: ['accept', 'dismiss'] },
        resolve: { type: 'boolean' },
        accept: { type: 'boolean' },
        promptText: { type: 'string' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'browser_emulate',
    description: 'Emulate device metrics, user agent, geolocation, timezone or network conditions.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        action: { type: 'string', enum: ['viewport', 'ua', 'geo', 'timezone', 'network', 'reset'] },
        width: { type: 'number' },
        height: { type: 'number' },
        mobile: { type: 'boolean' },
        userAgent: { type: 'string' },
        latitude: { type: 'number' },
        longitude: { type: 'number' },
        timezoneId: { type: 'string' },
        offline: { type: 'boolean' },
        latency: { type: 'number' },
        downloadKbps: { type: 'number' },
        uploadKbps: { type: 'number' },
        media: { type: 'string' },
        deviceMetrics: { type: 'object' }
      },
      required: ['action'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true }
  },
  {
    name: 'browser_eval',
    description: 'Evaluate a JavaScript expression in the page main world and return the serialized result.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        expression: { type: 'string' },
        awaitPromise: { type: 'boolean' }
      },
      required: ['expression'],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true }
  },
  {
    name: 'probe_http',
    description: 'Send an HTTP request from the extension background with the browser cookies.',
    inputSchema: {
      type: 'object',
      properties: {
        tabId: { ...TAB_ID_PARAM },
        method: { type: 'string' },
        path: { type: 'string' },
        headers: { type: 'object' },
        cookies: { type: 'object' },
        body: { type: 'string' },
        timeoutMs: { type: 'number' }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true }
  }
];

const TOOL_NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_TOOLS = 128;
const ANNOTATION_KEYS = ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'];

function normalizeSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }
  if (!schema.type) return { type: 'object', ...schema };
  return schema;
}

/**
 * 只保留 MCP 认识的四个布尔注解字段。
 * 未声明的字段保持缺省（undefined），不要补成「危险」默认值：
 * Codex 把「未声明」和「声明为可写」都当作需要批准。
 */
export function sanitizeAnnotations(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out = {};
  let found = false;
  for (const key of ANNOTATION_KEYS) {
    if (typeof value[key] === 'boolean') {
      out[key] = value[key];
      found = true;
    }
  }
  return found ? out : null;
}

/** Static tools in the {name, description, parameters} shape used by protocol v2. */
export function staticToolDefinitions() {
  return BROWSER_TOOLS.map(t => {
    const def = { name: t.name, description: t.description, parameters: t.inputSchema };
    const annotations = sanitizeAnnotations(t.annotations);
    if (annotations) def.annotations = annotations;
    return def;
  });
}

/** Validate and normalize a client supplied tool list ({name, description, parameters}). */
export function sanitizeClientTools(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!TOOL_NAME_RE.test(name) || seen.has(name)) continue;
    seen.add(name);
    const def = {
      name,
      description: typeof item.description === 'string' ? item.description.slice(0, 4000) : '',
      parameters: normalizeSchema(item.parameters || item.inputSchema)
    };
    // 注解必须原样带到 MCP server，否则 Codex 会拒掉所有调用
    const annotations = sanitizeAnnotations(item.annotations);
    if (annotations) def.annotations = annotations;
    out.push(def);
    if (out.length >= MAX_TOOLS) break;
  }
  return out;
}

/** OpenAI function-calling schemas; uses the client list when given, else the static list. */
export function openAiToolSchema(tools = null) {
  const source = Array.isArray(tools) && tools.length ? tools : staticToolDefinitions();
  return source.map(t => ({
    type: 'function',
    function: {
      name: t.name,
      description: t.description || '',
      parameters: normalizeSchema(t.parameters || t.inputSchema)
    }
  }));
}
