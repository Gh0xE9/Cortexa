export function formatPrompt(prompt, context, history, hasResume, systemPrompt) {
  const parts = [];
  // 系统提示词必须排在最前面，否则模型会把它当成普通上下文而不是指令
  const system = typeof systemPrompt === 'string' ? systemPrompt.trim() : '';
  if (system) parts.push(system);
  if (context && context.url) {
    parts.push(`[Active Browser Tab]\nTitle: ${context.title || ''}\nURL: ${context.url}`);
  }
  if (!hasResume && Array.isArray(history) && history.length) {
    const recent = history
      .slice(-8)
      .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${String(m.content || '').slice(0, 600)}`)
      .join('\n');
    if (recent) parts.push(`[Recent Conversation]\n${recent}`);
  }
  parts.push(prompt);
  return parts.join('\n\n');
}
