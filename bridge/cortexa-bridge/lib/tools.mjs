// Static fallback list of browser tools. The extension normally supplies its own
// tool list in POST /v1/turn; this list is only used when it does not.
export const BROWSER_TOOLS = [
  {
    name: 'page_context',
    description: 'Get basic context of the active tab (URL, title, domain and whether it can be automated).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'page_text',
    description: 'Read the visible text of the current page (script/style removed).',
    inputSchema: {
      type: 'object',
      properties: { maxChars: { type: 'number', description: 'Maximum number of characters, default 4000' } },
      additionalProperties: false
    }
  },
  {
    name: 'dom_query',
    description: 'Query page elements with a CSS selector and return count, text and attributes.',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: 'CSS selector' },
        limit: { type: 'number', description: 'Maximum number of results, default 20' },
        attributes: { type: 'array', items: { type: 'string' }, description: 'Attribute names to read' }
      },
      required: ['selector'],
      additionalProperties: false
    }
  },
  {
    name: 'page_storage',
    description: 'Read localStorage, sessionStorage or cookies of the page.',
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
    description: 'List, activate, open or close browser tabs, or detach the debugger.',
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
    description: 'Control browser navigation (goto / back / forward / reload).',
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
    description: 'Get a snapshot of interactive page elements with ref ids (used by click/type/select).',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: 'Maximum number of elements, default 80' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_click',
    description: 'Click a page element by ref or CSS selector.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Element ref returned by browser_snapshot' },
        selector: { type: 'string', description: 'CSS selector' },
        button: { type: 'string', enum: ['left', 'right', 'middle'] },
        double: { type: 'boolean' }
      },
      additionalProperties: false
    }
  },
  {
    name: 'browser_type',
    description: 'Type text into an input (optionally clear first and press Enter to submit).',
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
    description: 'Send a real keyboard key (Enter / Escape / Tab / Backspace, etc.).',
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
    description: 'Scroll the page or scroll an element into view.',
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
    description: 'Hover the mouse over an element.',
    inputSchema: {
      type: 'object',
      properties: { ref: { type: 'string' }, selector: { type: 'string' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_select',
    description: 'Select an option in a <select> element.',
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
    description: 'Take a screenshot of the current page.',
    inputSchema: {
      type: 'object',
      properties: { fullPage: { type: 'boolean' } },
      additionalProperties: false
    }
  },
  {
    name: 'browser_network',
    description: 'List network requests of the active tab or read a single response body.',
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
    description: 'Read console logs and exceptions of the active tab.',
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
    description: 'Wait for an element, a piece of text, or a fixed number of milliseconds.',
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
    description: 'Evaluate a JavaScript expression in the page main world and return the serialized result.',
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
    description: 'Send an HTTP request from the extension background with the browser cookies.',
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

const TOOL_NAME_RE = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_TOOLS = 128;

function normalizeSchema(schema) {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) {
    return { type: 'object', properties: {} };
  }
  if (!schema.type) return { type: 'object', ...schema };
  return schema;
}

/** Static tools in the {name, description, parameters} shape used by protocol v2. */
export function staticToolDefinitions() {
  return BROWSER_TOOLS.map(t => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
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
    out.push({
      name,
      description: typeof item.description === 'string' ? item.description.slice(0, 4000) : '',
      parameters: normalizeSchema(item.parameters || item.inputSchema)
    });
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
