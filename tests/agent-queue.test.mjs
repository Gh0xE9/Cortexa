import test from 'node:test';
import assert from 'node:assert/strict';

const posted = [];
globalThis.chrome = {
  runtime: {
    connect: () => ({
      onMessage: { addListener() {} },
      onDisconnect: { addListener() {} },
      postMessage: msg => posted.push(msg)
    }),
    onMessage: { addListener() {} },
    sendMessage: (_msg, cb) => cb && cb({ ok: true })
  },
  storage: {
    local: { get: (_k, cb) => cb && cb({}), set: () => {} },
    onChanged: { addListener() {} }
  }
};

const { AgentStore, textOf } = await import('../src/sidepanel/store.js');

function readyStore() {
  posted.length = 0;
  const store = new AgentStore();
  store.set({
    configLoaded: true,
    config: { backend: 'builtin', baseUrl: 'http://127.0.0.1:11434/v1', model: 'qwen2.5:14b' }
  });
  return store;
}

test('生成中发送消息自动进入队列，当前轮结束后按 FIFO 顺序自动发送', async () => {
  const store = readyStore();
  store.send('第一条任务');
  assert.equal(store.getState().streaming, true);
  assert.equal(posted.filter(m => m.type === 'CHAT').length, 1);

  store.send('第二条排队任务');
  store.send('第三条排队任务');
  assert.equal(store.getState().queue.length, 2);
  assert.equal(store.getState().queue[0].text, '第二条排队任务');
  assert.equal(store.getState().queue[1].text, '第三条排队任务');

  // 结束第一轮
  store.onEvent({ type: 'done', requestId: store.requestId, answer: '第一条完成' });
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(store.getState().streaming, true);
  assert.equal(store.getState().queue.length, 1);
  assert.equal(store.getState().queue[0].text, '第三条排队任务');
  const chats = posted.filter(m => m.type === 'CHAT');
  assert.equal(chats.length, 2);
  assert.equal(chats[1].messages[chats[1].messages.length - 1].content, '第二条排队任务');
});

test('插队（cutIn）：立即中止当前生成并优先发送指定队列项', () => {
  const store = readyStore();
  store.send('长耗时任务');
  store.enqueue('普通排队');
  store.enqueue('紧急插队任务');

  const urgent = store.getState().queue[1];
  const ok = store.cutIn(urgent.id);
  assert.equal(ok, true);

  assert.ok(posted.some(m => m.type === 'ABORT'), '插队应先发出 ABORT');
  assert.equal(store.getState().queue.length, 1);
  assert.equal(store.getState().queue[0].text, '普通排队');
  assert.equal(store.getState().streaming, true);

  const userMsgs = store.getState().messages.filter(m => m.role === 'user');
  assert.equal(textOf(userMsgs[userMsgs.length - 1].parts), '紧急插队任务');
});

test('输入框直接插队（cutIn rawText）与删除/清空队列', () => {
  const store = readyStore();
  store.send('任务 A');
  store.enqueue('排队 B');
  store.enqueue('排队 C');

  const firstId = store.getState().queue[0].id;
  store.removeQueued(firstId);
  assert.equal(store.getState().queue.length, 1);
  assert.equal(store.getState().queue[0].text, '排队 C');

  store.cutIn('立即插队指令', true);
  assert.equal(store.getState().queue.length, 1, '直接插队不应丢失已有队列');
  const chats = posted.filter(m => m.type === 'CHAT');
  assert.equal(chats[chats.length - 1].messages.at(-1).content, '立即插队指令');

  store.clearQueue();
  assert.equal(store.getState().queue.length, 0);
});
