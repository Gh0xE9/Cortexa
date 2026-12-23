import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

globalThis.self = globalThis;

const sent = [];
const detached = [];
const busyTabs = new Set();
const sessionStore = {};
let eventListener = null;
let evalImpl = () => undefined;

globalThis.chrome = {
  storage: {
    local: { get: async () => ({}), set: async () => {} },
    session: {
      get: async key => ({ [key]: sessionStore[key] }),
      set: async patch => { Object.assign(sessionStore, patch); },
      remove: async key => { delete sessionStore[key]; }
    }
  },
  tabs: {
    get: async id => ({ id, url: 'https://example.com/', title: 'Example' }),
    query: async () => [{ id: 1, url: 'https://example.com/' }]
  },
  runtime: { sendMessage: async () => {} },
  debugger: {
    attach: async ({ tabId }) => {
      if (busyTabs.has(tabId)) throw new Error(`Another debugger is already attached to the tab with id: ${tabId}.`);
    },
    detach: async ({ tabId }) => { detached.push(tabId); },
    sendCommand: async ({ tabId }, method, params) => {
      if (busyTabs.has(tabId)) throw new Error('Cannot access a chrome-extension:// URL of different extension');
      sent.push({ tabId, method, params });
      if (method === 'Runtime.evaluate') {
        new Function(`return (${params.expression});`); // must at least parse
        const value = evalImpl(params.expression, params);
        return { result: value === undefined ? { type: 'undefined' } : { type: typeof value, value } };
      }
      if (method === 'Page.getLayoutMetrics') return { cssContentSize: { x: 0, y: 0, width: 1280.4, height: 50000 } };
      if (method === 'Page.captureScreenshot') return { data: 'QUJDRA==' };
      return {};
    },
    onEvent: { addListener(fn) { eventListener = fn; } },
    onDetach: { addListener() {} }
  }
};

require('../extension/background/common.js');
require('../extension/background/browser.js');
const browser = globalThis.CORTEXA_BROWSER;

const methods = (filter = () => true) => sent.filter(filter).map(item => item.method);

test('dead exports are gone, run tracking is exposed', () => {
  assert.equal(browser.isAttached, undefined);
  assert.equal(browser.getShot, undefined);
  assert.equal(browser.stateOf, undefined);
  assert.equal(typeof browser.beginRun, 'function');
  assert.equal(typeof browser.endRun, 'function');
});

test('a foreign debugger is reported instead of treated as success', async () => {
  busyTabs.add(7);
  await assert.rejects(browser.attach(7), /Another debugger \(DevTools or another extension\)/);
  busyTabs.delete(7);
});

test('redirects re-using a requestId are recorded once', async () => {
  await browser.attach(1);
  const fire = () => eventListener({ tabId: 1 }, 'Network.requestWillBeSent', { requestId: 'r1', request: { url: 'https://example.com/a', method: 'GET' } });
  fire();
  fire();
  const list = await browser.network(1, {});
  assert.equal(list.captured, 1);
  assert.equal(list.items.length, 1);
});

test('dialogs are auto-handled only while a run is driving the tab', async () => {
  await browser.attach(1);
  sent.length = 0;
  eventListener({ tabId: 1 }, 'Page.javascriptDialogOpening', { type: 'alert', message: 'outside' });
  assert.ok(!methods().includes('Page.handleJavaScriptDialog'));
  const token = browser.beginRun();
  await browser.attach(1);
  eventListener({ tabId: 1 }, 'Page.javascriptDialogOpening', { type: 'alert', message: 'inside' });
  assert.ok(methods().includes('Page.handleJavaScriptDialog'));
  browser.endRun(token);
  await browser.detach(1);
});

test('debugger detaches 30s after the run ends unless a new run touches the tab', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    detached.length = 0;
    let token = browser.beginRun();
    await browser.attach(1);
    browser.endRun(token);
    mock.timers.tick(29000);
    assert.deepEqual(detached, []);
    token = browser.beginRun();
    await browser.attach(1);
    mock.timers.tick(5000);
    assert.deepEqual(detached, [], 'a new run must cancel the idle timer');
    browser.endRun(token);
    mock.timers.tick(30000);
    await Promise.resolve();
    assert.deepEqual(detached, [1]);
  } finally {
    mock.timers.reset();
  }
});

test('pressKey: no char event for shortcuts, digits map to Digit codes', async () => {
  sent.length = 0;
  await browser.key(1, { key: 'Control+A', settleMs: 1 });
  const shortcut = sent.filter(item => item.method === 'Input.dispatchKeyEvent');
  assert.deepEqual(shortcut.map(item => item.params.type), ['rawKeyDown', 'keyUp']);
  assert.equal(shortcut[0].params.code, 'KeyA');
  assert.equal(shortcut[0].params.modifiers, 2);

  sent.length = 0;
  await browser.key(1, { key: '5', settleMs: 1 });
  const digit = sent.filter(item => item.method === 'Input.dispatchKeyEvent');
  assert.deepEqual(digit.map(item => item.params.type), ['rawKeyDown', 'char', 'keyUp']);
  assert.equal(digit[0].params.code, 'Digit5');
  assert.equal(digit[0].params.windowsVirtualKeyCode, 53);

  sent.length = 0;
  await browser.key(1, { key: 'enter', settleMs: 1 });
  assert.equal(sent.find(item => item.method === 'Input.dispatchKeyEvent').params.code, 'Enter');
});

function fakeRect(left, top, width, height) {
  return () => ({ left, top, width, height });
}

test('refs inside iframes resolve against the iframe document with offsets; contenteditable clear works', async () => {
  const win = {
    Event: class { constructor(type) { this.type = type; } },
    getSelection: () => ({ removeAllRanges() {}, addRange() {} })
  };
  const events = [];
  const inner = {
    tagName: 'DIV',
    isContentEditable: true,
    textContent: 'old text',
    innerText: 'old text',
    disabled: false,
    getBoundingClientRect: fakeRect(10, 20, 50, 10),
    scrollIntoView() {},
    focus() {},
    dispatchEvent(event) { events.push(event.type); }
  };
  const innerDoc = {
    defaultView: win,
    querySelector: q => (q === '[data-cortexa-ref="e1"]' ? inner : null),
    createRange: () => ({ selectNodeContents() {} }),
    execCommand: () => { inner.textContent = ''; return true; }
  };
  inner.ownerDocument = innerDoc;
  const frame = {
    contentDocument: innerDoc,
    clientLeft: 2,
    clientTop: 3,
    getBoundingClientRect: fakeRect(100, 200, 400, 300),
    scrollIntoView() {}
  };
  const topDoc = {
    querySelector: () => null,
    querySelectorAll: q => (q === 'iframe,frame' ? [frame] : [])
  };
  evalImpl = expression => {
    if (expression.includes('clearTags')) {
      return { items: [{ ref: 'e1', tag: 'div', frameIndex: 0, frame: 'iframe[0]', selector: 'html > body > div', visible: true }], frames: 1 };
    }
    const fn = new Function('document', 'window', 'getComputedStyle', `return (${expression});`);
    return fn(topDoc, win, () => ({ paddingLeft: '0px', paddingTop: '0px' }));
  };
  try {
    const snap = await browser.snapshot(1, 10);
    assert.equal(snap.items[0].ref, 'e1');
    sent.length = 0;
    const result = await browser.type(1, { ref: 'e1', text: 'new', clear: true, settleMs: 1 });
    const press = sent.find(item => item.method === 'Input.dispatchMouseEvent' && item.params.type === 'mousePressed');
    assert.equal(press.params.x, 137);
    assert.equal(press.params.y, 228);
    assert.equal(inner.textContent, '', 'contenteditable must be cleared without "Illegal invocation"');
    assert.ok(sent.some(item => item.method === 'Input.insertText' && item.params.text === 'new'));
    assert.equal(result.ok, true);
  } finally {
    evalImpl = () => undefined;
  }
});

test('full-page screenshot uses layout metrics clip, jpeg, height cap, and keeps one full-page shot', async () => {
  sent.length = 0;
  const first = await browser.screenshot(1, { fullPage: true });
  const capture = sent.find(item => item.method === 'Page.captureScreenshot');
  assert.equal(capture.params.format, 'jpeg');
  assert.equal(capture.params.quality, 80);
  assert.equal(capture.params.captureBeyondViewport, true);
  assert.deepEqual(capture.params.clip, { x: 0, y: 0, width: 1281, height: 16384, scale: 1 });
  assert.equal(first.truncated, true);
  await browser.screenshot(1, { fullPage: true });
  const shots = sessionStore.cortexa_shots;
  assert.equal(shots.filter(shot => shot.fullPage).length, 1);
  assert.match(shots[0].dataUrl, /^data:image\/jpeg;base64,/);
});

test('go() refuses non-http(s) navigation', async () => {
  await assert.rejects(browser.go(1, { url: 'javascript:alert(1)' }), /Only http\(s\) URLs/);
  await assert.rejects(browser.tabs(1, { action: 'open', url: 'file:///etc/passwd' }), /Only http\(s\) URLs/);
});
