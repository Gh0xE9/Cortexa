import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { parseBlocks, parseInline, safeHref } from '../markdown.js';
import { highlightCode } from '../highlight.js';
import { buildStreamParts, autospace } from '../stream.js';
import { copyText } from '../util.js';
import { t } from '../i18n.js';
import { IconCheck, IconCopy } from './icons.jsx';

function CodeBlock({ lang, text, uiLang = 'auto' }) {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  const tokens = useMemo(() => highlightCode(text, lang), [text, lang]);

  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const onCopy = async () => {
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="md-code">
      <div className="md-code-head">
        <span>{lang || t(uiLang, 'md.code')}</span>
        <button type="button" className={`md-code-copy${copied ? ' ok' : ''}`} onClick={onCopy}>
          {copied ? <IconCheck /> : <IconCopy />}
          <span>{copied ? t(uiLang, 'msg.copied') : t(uiLang, 'msg.copy')}</span>
        </button>
      </div>
      <pre>
        <code>
          {tokens.map((tok, i) => (
            tok.type === 'plain'
              ? <Fragment key={i}>{tok.text}</Fragment>
              : <span key={i} className={`syn-${tok.type}`}>{tok.text}</span>
          ))}
        </code>
      </pre>
    </div>
  );
}

function withBreaks(text, keyPrefix, streamReveal = false) {
  const lines = String(text).split('\n');
  if (!streamReveal) {
    // 静态路径：中英混排自动补空格（逐行处理，与流式路径保持一致）
    return lines.map((part, index) => (
      index === 0
        ? <Fragment key={`${keyPrefix}t${index}`}>{autospace(part)}</Fragment>
        : <Fragment key={`${keyPrefix}t${index}`}><br />{autospace(part)}</Fragment>
    ));
  }
  return lines.map((part, lineIndex) => {
    const { buckets, live } = buildStreamParts(part);
    return (
      <Fragment key={`${keyPrefix}l${lineIndex}`}>
        {lineIndex > 0 ? <br /> : null}
        {buckets.map(b => (
          <Fragment key={b.key}>{b.text}</Fragment>
        ))}
        {live.map(seg => (
          <span key={seg.key} className="cx-stream-seg">{seg.text}</span>
        ))}
      </Fragment>
    );
  });
}

function Inline({ text, streamReveal = false, uiLang = 'auto' }) {
  return parseInline(text).map((token, index) => {
    if (token.type === 'code') return <code key={index}>{token.text}</code>;
    if (token.type === 'strong') return <strong key={index}>{token.text}</strong>;
    if (token.type === 'em') return <em key={index}>{token.text}</em>;
    if (token.type === 'del') return <del key={index}>{token.text}</del>;
    if (token.type === 'link') {
      const href = safeHref(token.href);
      if (!href) return <Fragment key={index}>{token.text}</Fragment>;
      return (
        <a key={index} href={href} target="_blank" rel="noreferrer noopener">
          {token.text || href}
        </a>
      );
    }
    if (token.type === 'image') {
      const href = safeHref(token.href);
      const label = token.alt || token.href || t(uiLang, 'md.image');
      if (!href) return <Fragment key={index}>{t(uiLang, 'md.imageLabel', { label })}</Fragment>;
      return (
        <a key={index} className="md-img-ref" href={href} target="_blank" rel="noreferrer noopener">
          {t(uiLang, 'md.imageLabel', { label })}
        </a>
      );
    }
    return <Fragment key={index}>{withBreaks(token.text, index, streamReveal)}</Fragment>;
  });
}

function Align({ value }) {
  return value ? { textAlign: value } : undefined;
}

function Items({ block, streamReveal = false, showCaret = false, uiLang = 'auto' }) {
  const lastIdx = block.items.length - 1;
  return block.items.map((item, index) => {
    const active = streamReveal && index === lastIdx;
    if (item && typeof item === 'object') {
      return (
        <li key={index} className="md-task" data-checked={item.checked ? '1' : '0'}>
          <span className="md-check">{item.checked ? <IconCheck /> : null}</span>
          <span>
            <Inline text={item.text} streamReveal={active} uiLang={uiLang} />
            {showCaret && active ? <span className="cx-stream-caret" aria-hidden="true" /> : null}
          </span>
        </li>
      );
    }
    return (
      <li key={index}>
        <Inline text={item} streamReveal={active} uiLang={uiLang} />
        {showCaret && active ? <span className="cx-stream-caret" aria-hidden="true" /> : null}
      </li>
    );
  });
}

function Block({ block, liveBlock = false, uiLang = 'auto' }) {
  const cls = liveBlock ? 'cx-stream-block' : undefined;
  if (block.type === 'code') {
    return (
      <div className={cls}>
        <CodeBlock lang={block.lang} text={block.text} uiLang={uiLang} />
      </div>
    );
  }
  if (block.type === 'table') {
    return (
      <div className={`md-table-wrap${cls ? ` ${cls}` : ''}`}>
        <table className="md-table">
          <thead>
            <tr>
              {block.head.map((cell, index) => (
                <th key={index} style={Align({ value: block.align[index] })}><Inline text={cell} uiLang={uiLang} /></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} style={Align({ value: block.align[cellIndex] })}><Inline text={cell} uiLang={uiLang} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (block.type === 'hr') return <hr className="md-hr" />;
  if (block.type === 'quote') {
    return (
      <blockquote className={`md-quote${cls ? ` ${cls}` : ''}`}>
        <Inline text={block.text} streamReveal={liveBlock} uiLang={uiLang} />
        {liveBlock ? <span className="cx-stream-caret" aria-hidden="true" /> : null}
      </blockquote>
    );
  }
  if (block.type === 'heading') {
    // 用真正的 h1–h6 承载标题，读屏可按标题跳转，正文也能形成大纲
    const Tag = `h${Math.min(6, Math.max(1, block.level))}`;
    return (
      <Tag className={`md-h${cls ? ` ${cls}` : ''}`} data-level={block.level}>
        <Inline text={block.text} streamReveal={liveBlock} uiLang={uiLang} />
        {liveBlock ? <span className="cx-stream-caret" aria-hidden="true" /> : null}
      </Tag>
    );
  }
  if (block.type === 'ul' || block.type === 'ol') {
    const Tag = block.type === 'ul' ? 'ul' : 'ol';
    const tagCls = [block.task ? 'md-list-task' : '', cls || ''].filter(Boolean).join(' ') || undefined;
    return (
      <Tag className={tagCls}>
        <Items block={block} streamReveal={liveBlock} showCaret={liveBlock} uiLang={uiLang} />
      </Tag>
    );
  }
  return (
    <p className={cls}>
      <Inline text={block.text} streamReveal={liveBlock} uiLang={uiLang} />
      {liveBlock ? <span className="cx-stream-caret" aria-hidden="true" /> : null}
    </p>
  );
}

const CJK_RE = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/g;
const LATIN_RE = /[A-Za-z]/g;

/**
 * 内容语言判定：以汉字是否占主导为准。
 * 纯拉丁内容一律按英文排版（即便界面是中文），中文夹杂一个词的英文回答也保留拉丁排版。
 */
function detectContentLang(text) {
  const source = String(text || '');
  const cjk = (source.match(CJK_RE) || []).length;
  if (!cjk) return 'en';
  const latin = (source.match(LATIN_RE) || []).length;
  const ratio = cjk / (cjk + latin);
  return cjk >= 2 && ratio >= 0.08 ? 'zh-CN' : 'en';
}

export default function Markdown({ text, className = 'md', streaming = false, lang = 'auto' }) {
  const blocks = useMemo(() => parseBlocks(text), [text]);
  const contentLang = useMemo(() => detectContentLang(text), [text]);
  if (!blocks.length) return null;
  const lastIndex = blocks.length - 1;
  return (
    <div className={className} lang={contentLang}>
      {blocks.map((block, index) => (
        <Block key={index} block={block} liveBlock={Boolean(streaming) && index === lastIndex} uiLang={lang} />
      ))}
    </div>
  );
}
