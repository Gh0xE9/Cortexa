import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { IconAlert, IconCheck, IconChevron } from './icons.jsx';
import { t } from '../i18n.js';

const short = (value, max) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  if (!text) return '';
  return text.length > max ? text.slice(0, max) + '…' : text;
};

const argSummary = args => {
  const entries = Object.entries(args || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (!entries.length) return '';
  return entries.slice(0, 2).map(([k, v]) => `${k}=${short(v, 28)}`).join(' ');
};

const pretty = value => {
  if (typeof value !== 'string') return JSON.stringify(value || {}, null, 2);
  try { return JSON.stringify(JSON.parse(value), null, 2); } catch (_) { return value; }
};

const duration = ms => {
  if (!ms || ms < 50) return '';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`;
};

const ToolCard = memo(function ToolCard({ tool, mode = 'auto', lang = 'auto' }) {
  const state = tool.state === 'running' ? 'running' : tool.ok === false ? 'error' : 'done';
  const summary = useMemo(() => argSummary(tool.args), [tool.args]);
  const ms = duration(tool.ms);
  const defaultOpen = mode === 'none';
  const [open, setOpen] = useState(defaultOpen);
  const touched = useRef(false);

  useEffect(() => { touched.current = false; }, [mode]);
  useEffect(() => {
    if (!touched.current) setOpen(defaultOpen);
  }, [defaultOpen, mode]);

  const formattedArgs = useMemo(() => (open ? pretty(tool.args) : ''), [open, tool.args]);
  const formattedPreview = useMemo(() => (open && tool.preview ? pretty(tool.preview) : ''), [open, tool.preview]);

  const toggle = () => {
    touched.current = true;
    setOpen(v => !v);
  };

  return (
    <div className={`cx-tool${open ? ' open' : ''}`} data-state={state}>
      <button type="button" className="cx-tool-head" onClick={toggle}>
        {state === 'running' ? (
          <span className="cx-spinner" />
        ) : (
          <span className="cx-tool-status">
            {state === 'error' ? <IconAlert /> : <IconCheck />}
          </span>
        )}
        <span className={`cx-tool-name${state === 'running' ? ' cx-shimmer-text' : ''}`}>
          {tool.name}
        </span>
        {summary ? <span className="cx-tool-args">{summary}</span> : <span className="cx-tool-args" />}
        {ms ? <span className="cx-tool-ms">{ms}</span> : null}
        <span className="cx-tool-caret"><IconChevron /></span>
      </button>
      {tool.shot && !open ? (
        <button
          type="button"
          className="cx-tool-shot-thumb"
          onClick={() => { touched.current = true; setOpen(true); }}
          title={t(lang, 'tool.expandShot')}
        >
          <img src={tool.shot} alt={t(lang, 'tool.shotAlt')} />
        </button>
      ) : null}
      {open ? (
        <div className="cx-tool-body">
          {tool.shot ? <img className="cx-tool-shot" src={tool.shot} alt={t(lang, 'tool.shotAlt')} /> : null}
          <div className="cx-tool-label">{t(lang, 'tool.args')}</div>
          <pre className="cx-tool-pre">{formattedArgs}</pre>
          {formattedPreview ? (
            <>
              <div className="cx-tool-label">{t(lang, 'tool.output')}</div>
              <pre className="cx-tool-pre">{formattedPreview}</pre>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

export default ToolCard;
