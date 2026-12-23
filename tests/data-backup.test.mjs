import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

globalThis.self = globalThis;

/* ------------------------------------------------------------------ *
 * 共享的 chrome / 存储 mock：后台脚本与侧边栏 store 共用同一份数据，
 * 这样「导出 → 清空 → 导入」跑的是真实往返，而不是各测各的。
 * ------------------------------------------------------------------ */

const storage = {};
let messageListener = null;

const clone = value => JSON.parse(JSON.stringify(value));

globalThis.chrome = {
  storage: {
    local: {
      get: (keys, callback) => {
        const list = Array.isArray(keys) ? keys : [keys];
        const out = {};
        for (const key of list) if (key in storage) out[key] = storage[key];
        if (typeof callback === 'function') {
          callback(out);
          return undefined;
        }
        return Promise.resolve(out);
      },
      set: async patch => { Object.assign(storage, clone(patch)); },
      remove: async keys => {
        for (const key of (Array.isArray(keys) ? keys : [keys])) delete storage[key];
      }
    },
    onChanged: { addListener() { } }
  },
  runtime: {
    onConnect: { addListener() { } },
    onMessage: { addListener(fn) { messageListener = fn; } },
    getManifest: () => ({ version: '0.0.4' }),
    getPlatformInfo: async () => ({ os: 'mac' }),
    sendMessage: (message, callback) => {
      messageListener({ ...message }, {}, response => callback(response));
    }
  },
  tabs: {
    get: async id => ({ id, url: 'https://example.com/page', title: 'Example' }),
    query: async () => []
  }
};

globalThis.CORTEXA_BROWSER = {
  beginRun() { return 0; },
  endRun() { },
  evaluate: async () => 2,
  go: async () => ({ ok: true }),
  tabs: async () => ({ ok: true })
};

require('../extension/background/common.js');
require('../extension/background/agent.js');

const agent = globalThis.CORTEXA_AGENT;
const { AgentStore } = await import('../src/sidepanel/store.js');

const sendMsg = payload => new Promise(resolve => {
  messageListener({ to: 'agent', ...payload }, {}, resolve);
});

const resetStorage = () => {
  for (const key of Object.keys(storage)) delete storage[key];
};

const seed = () => {
  storage.cortexa_agent = { provider: 'openai', baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o-mini' };
  storage.cortexa_agent_sessions = {
    v: 1,
    order: ['s1'],
    items: {
      s1: {
        id: 's1',
        site: 'example.com',
        url: 'https://example.com/page',
        title: '示例会话',
        createdAt: 1,
        updatedAt: 2,
        messages: [{ role: 'user', parts: [{ type: 'text', text: '你好' }], ts: 1 }]
      }
    }
  };
  storage.cortexa_model_profiles = [
    { id: 'p1', name: 'DeepSeek', provider: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk-ds', model: 'deepseek-chat', models: ['deepseek-chat'] }
  ];
  storage.cortexa_active_profile = 'p1';
  storage.cortexa_theme = 'dark';
  storage.cortexa_lang = 'zh';
  storage['agent.collapse'] = 'all';
  storage.unrelated_setting = '不该出现在备份里';
};

test('导出：只收集备份范围内的键，外部数据不外泄', async () => {
  resetStorage();
  seed();
  const reply = await sendMsg({ type: 'AGENT_DATA_EXPORT' });
  assert.equal(reply.ok, true);
  assert.equal(reply.payload.app, 'cortexa');
  assert.equal(reply.payload.format, 1);
  assert.equal(reply.payload.extensionVersion, '0.0.4');
  assert.ok(reply.payload.exportedAt, '导出时间戳缺失');
  assert.deepEqual(
    Object.keys(reply.payload.data).sort(),
    ['agent.collapse', 'cortexa_active_profile', 'cortexa_agent', 'cortexa_agent_sessions', 'cortexa_lang', 'cortexa_model_profiles', 'cortexa_theme'].sort()
  );
  assert.equal(reply.payload.data.unrelated_setting, undefined);
});

test('导出导入往返：清空存储后导入，数据与原始完全一致', async () => {
  resetStorage();
  seed();
  const exported = (await sendMsg({ type: 'AGENT_DATA_EXPORT' })).payload;
  const snapshot = clone(storage);

  resetStorage();
  assert.deepEqual(Object.keys(storage), [], '导入前存储应为空');

  const reply = await sendMsg({ type: 'AGENT_DATA_IMPORT', payload: exported });
  assert.equal(reply.ok, true);
  assert.ok(reply.restored.includes('cortexa_agent'));
  assert.ok(reply.restored.includes('cortexa_agent_sessions'));
  for (const key of ['cortexa_agent', 'cortexa_agent_sessions', 'cortexa_model_profiles', 'cortexa_active_profile', 'cortexa_theme', 'cortexa_lang', 'agent.collapse']) {
    assert.deepEqual(storage[key], snapshot[key], key + ' 往返后不一致');
  }
});

test('导入：旧版存储键自动归一到新键', async () => {
  resetStorage();
  storage.nxe_agent = { provider: 'custom', baseUrl: 'https://legacy.test/v1', model: 'legacy-model' };
  storage.mapus_agent = { provider: 'custom', baseUrl: 'https://mapus.test/v1', model: 'mapus-model' };
  storage.mapus_model_profiles = [
    { id: 'p0', name: '旧档案', provider: 'custom', baseUrl: 'https://legacy.test/v1', model: 'legacy-model' }
  ];
  const legacyPayload = {
    app: 'cortexa',
    format: 1,
    exportedAt: new Date().toISOString(),
    data: {
      nxe_agent: storage.nxe_agent,
      mapus_agent: storage.mapus_agent,
      mapus_model_profiles: storage.mapus_model_profiles
    }
  };

  resetStorage();
  const reply = await sendMsg({ type: 'AGENT_DATA_IMPORT', payload: legacyPayload });
  assert.equal(reply.ok, true);
  assert.equal(storage.cortexa_agent.baseUrl, 'https://legacy.test/v1', 'nxe_agent 应归一到 cortexa_agent');
  assert.equal(storage.cortexa_model_profiles[0].name, '旧档案');
  assert.equal(storage.nxe_agent, undefined, '旧键不应写回');
  assert.equal(storage.mapus_agent, undefined, '旧键不应写回');
  assert.equal(storage.mapus_model_profiles, undefined, '旧键不应写回');
  assert.ok(reply.restored.includes('cortexa_agent'));
});

test('旧版存储键在读取时自动迁移到新键', async () => {
  resetStorage();
  storage.mapus_agent = { provider: 'openai', model: 'gpt-4o-mini', apiKey: 'sk-legacy' };
  storage.mapus_agent_sessions = { v: 1, order: [], items: {} };

  const config = await agent.readConfig();
  assert.equal(config.model, 'gpt-4o-mini');
  assert.equal(storage.cortexa_agent.model, 'gpt-4o-mini', '旧配置键应迁移到新键');
  assert.equal(storage.mapus_agent, undefined, '旧配置键应被清理');

  await agent.listSessions('');
  assert.ok(storage.cortexa_agent_sessions !== undefined, '旧会话键应迁移到新键');
  assert.equal(storage.mapus_agent_sessions, undefined, '旧会话键应被清理');
});

test('导入：备份内容非法或无可恢复数据时拒绝并保持存储不变', async () => {
  resetStorage();
  const malformed = await sendMsg({ type: 'AGENT_DATA_IMPORT', payload: { app: 'cortexa', format: 1, data: 'not-an-object' } });
  assert.equal(malformed.ok, false);
  assert.match(String(malformed.error), /Invalid backup file|备份文件格式不正确/);

  const nothing = await sendMsg({ type: 'AGENT_DATA_IMPORT', payload: { app: 'cortexa', format: 1, data: { unrelated_setting: 1 } } });
  assert.equal(nothing.ok, false);
  assert.match(String(nothing.error), /No restorable data|没有可恢复的数据/);

  assert.deepEqual(Object.keys(storage), [], '失败的导入不应写入任何数据');
});

test('侧边栏：exportData 拿到备份，importData 恢复后刷新配置、档案与会话', async () => {
  resetStorage();
  seed();
  const panel = new AgentStore();

  const payload = await panel.exportData();
  assert.equal(payload.app, 'cortexa');
  assert.equal(payload.data.cortexa_agent.model, 'gpt-4o-mini');
  assert.equal(payload.data.cortexa_agent_sessions.items.s1.title, '示例会话');

  resetStorage();
  const reply = await panel.importData(payload);
  assert.equal(reply.ok, true);
  assert.equal(panel.state.config.model, 'gpt-4o-mini');
  assert.equal(panel.state.profiles.length, 1);
  assert.equal(panel.state.profiles[0].name, 'DeepSeek');
  assert.equal(panel.state.sessions.length, 1);
  assert.equal(panel.state.sessions[0].title, '示例会话');
  assert.ok(panel.state.toast, '导入后应有提示');
  assert.match(panel.state.toast.message, /Restored|恢复/);

  clearTimeout(panel.toastTimer);
});

test('侧边栏：后台报错时 exportData 返回 null、importData 不抛异常', async () => {
  resetStorage();
  const panel = new AgentStore();
  const original = globalThis.chrome.runtime.sendMessage;
  globalThis.chrome.runtime.sendMessage = (message, callback) => {
    callback({ ok: false, error: 'boom' });
  };
  try {
    assert.equal(await panel.exportData(), null);
    const reply = await panel.importData({ data: {} });
    assert.equal(reply.ok, false);
    assert.ok(reply.error);
  } finally {
    globalThis.chrome.runtime.sendMessage = original;
    clearTimeout(panel.toastTimer);
  }
});
