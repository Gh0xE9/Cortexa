import { memo, useEffect, useMemo, useRef, useState } from 'react';
import Markdown from './Markdown.jsx';
import ToolCard from './ToolCard.jsx';
import ReasoningBlock from './ReasoningBlock.jsx';
import { IconCheck, IconChevron, IconCopy, IconEdit, IconFold, IconPicker, IconRefresh } from './icons.jsx';
import { elementOf, elementSummary, textOf } from '../store.js';
import { t } from '../i18n.js';

const LONG_CHAR = 2000;

function toBlocks(parts) {
  const blocks = [];
  for (const part of parts || []) {
    if (!part) continue;
    if (part.type === 'tool') {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'tools') last.items.push(part);
      else blocks.push({ type: 'tools', items: [part] });
      continue;
    }
    if (part.type === 'reasoning' && part.text) {
      blocks.push({ type: 'reasoning', text: part.text, step: Number(part.step) || 0 });
      continue;
    }
    if (part.type === 'text' && part.text) blocks.push({ type: 'text', text: part.text });
  }
  return blocks;
}

function measure(blocks) {
  let chars = 0;
  let tools = 0;
  let thinks = 0;
  for (const block of blocks) {
    if (block.type === 'tools') {
      tools += block.items.length;
      for (const item of block.items) chars += String(item.preview || '').length;
      continue;
    }
    if (block.type === 'reasoning') {
      thinks += 1;
      chars += (block.text || '').length;
      continue;
    }
    chars += (block.text || '').length;
  }
  return { chars, tools, thinks, long: chars > LONG_CHAR || tools > 6 || blocks.length > 10 };
}

function oneLine(value, max) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? text.slice(0, max) + '…' : text;
}

const MessageItem = memo(function MessageItem({ message, live, isLast = false, onCopy, onRetry, onEdit, mode = 'auto', lang = 'auto' }) {
  const text = textOf(message.parts);
  const blocks = useMemo(() => toBlocks(message.parts), [message.parts]);
  const stat = useMemo(() => measure(blocks), [blocks]);
  const lastThinking = blocks.map(b => b.type).lastIndexOf('reasoning');
  const lastTextIndex = blocks.map(b => b.type).lastIndexOf('text');
  const busy = blocks.some(b => b.type === 'tools' && b.items.some(i => i.state === 'running'));
  const usage = message.usage && message.usage.total_tokens ? message.usage.total_tokens : 0;
  const autoFold = !live && mode === 'all';
  const [open, setOpen] = useState(!autoFold);
  const [copied, setCopied] = useState(false);
  const touched = useRef(false);
  const copyTimer = useRef(null);

  useEffect(() => () => clearTimeout(copyTimer.current), []);
  useEffect(() => { touched.current = false; }, [mode]);
  useEffect(() => {
    if (!touched.current) setOpen(!autoFold);
  }, [autoFold, message.id, mode, live]);

  const handleCopy = value => {
    onCopy(value);
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1500);
  };

  if (message.role === 'user') {
    const picked = elementOf(message.parts);
    return (
      <div className="cx-msg user">
        <div className="cx-user-card">
          {picked ? (
            <div className="cx-picked-row in-msg">
              <span className="cx-picked-chip in-msg" title={picked.selector || picked.label}>
                <IconPicker />
                <code className="cx-picked-tag">&lt;{picked.tag || 'el'}&gt;</code>
                {elementSummary(picked) ? (
                  <span className="cx-picked-label">{elementSummary(picked)}</span>
                ) : null}
              </span>
            </div>
          ) : null}
          <div className="cx-user-text">{text}</div>
          <div className="cx-user-tools">
            {onEdit ? (
              <button
                type="button"
                className="cx-mini-btn"
                onClick={() => onEdit(text)}
                title={t(lang, 'msg.editTip')}
              >
                <IconEdit />
              </button>
            ) : null}
            <button
              type="button"
              className={`cx-mini-btn${copied ? ' ok' : ''}`}
              onClick={() => handleCopy(text)}
              title={copied ? t(lang, 'msg.copied') : t(lang, 'msg.copyPrompt')}
            >
              {copied ? <IconCheck /> : <IconCopy />}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const summary = oneLine(text || (blocks.length ? t(lang, 'msg.browserLog') : ''), 100);

  if (!open) {
    return (
      <div className="cx-msg assistant">
        <button
          type="button"
          className="cx-fold-bar"
          onClick={() => { touched.current = true; setOpen(true); }}
        >
          <IconChevron />
          <span className="cx-fold-sum">{summary || t(lang, 'msg.folded')}</span>
          <span className="cx-fold-meta">
            {stat.tools ? t(lang, 'msg.actions', { count: stat.tools }) : ''}
            {stat.chars ? `${stat.tools ? ' · ' : ''}${t(lang, 'msg.chars', { count: stat.chars })}` : ''}
          </span>
        </button>
        {message.error ? <div className="cx-msg-error">{message.error}</div> : null}
      </div>
    );
  }

  return (
    <div className="cx-msg assistant">
      <div className="cx-turn-body">
        {blocks.map((block, index) => {
          if (block.type === 'tools') {
            return (
              <div className="cx-tools" key={`t${index}`}>
                {block.items.map((item, inner) => (
                  <ToolCard key={item.callId || `${index}_${inner}`} tool={item} mode={mode} lang={lang} />
                ))}
              </div>
            );
          }
          if (block.type === 'reasoning') {
            return (
              <ReasoningBlock
                key={`r${index}`}
                text={block.text}
                step={block.step}
                live={Boolean(live) && index === lastThinking && index === blocks.length - 1}
                mode={mode}
                lang={lang}
              />
            );
          }
          return (
            <Markdown
              key={`m${index}`}
              text={block.text}
              lang={lang}
              streaming={Boolean(live) && index === lastTextIndex && index === blocks.length - 1}
            />
          );
        })}
        {message.error ? <div className="cx-msg-error">{message.error}</div> : null}
        {!blocks.length && !message.error ? (
          <div className="cx-msg-note">
            <span className="cx-spinner" />
            <span className="cx-shimmer-text">
              {busy ? t(lang, 'msg.runningTool') : t(lang, 'msg.generating')}
            </span>
          </div>
        ) : null}
        {message.aborted ? <div className="cx-msg-note">{t(lang, 'msg.stopped')}</div> : null}
        {!live && (text || message.error || blocks.length) ? (
          <div className="cx-msg-actions">
            {text ? (
              <button
                type="button"
                className={`cx-mini-btn${copied ? ' ok' : ''}`}
                onClick={() => handleCopy(text)}
                title={copied ? t(lang, 'msg.copied') : t(lang, 'msg.copyReply')}
              >
                {copied ? <IconCheck /> : <IconCopy />}
              </button>
            ) : null}
            {message.error && isLast ? (
              <button type="button" className="cx-mini-btn" onClick={onRetry} title={t(lang, 'msg.retry')}>
                <IconRefresh />
              </button>
            ) : null}
            <button
              type="button"
              className="cx-mini-btn"
              onClick={() => { touched.current = true; setOpen(false); }}
              title={t(lang, 'msg.collapse')}
            >
              <IconFold />
            </button>
            {usage ? <span className="cx-usage">{t(lang, 'msg.tokens', { n: usage })}</span> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
});

export default MessageItem;
