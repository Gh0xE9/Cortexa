export function formatPrompt(prompt, context, history, hasResume) {
  const parts = [];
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
