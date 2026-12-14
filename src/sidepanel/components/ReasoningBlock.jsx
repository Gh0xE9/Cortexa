import { useEffect, useRef, useState } from 'react';
import { IconChevron } from './icons.jsx';
import { t } from '../i18n.js';

const oneLine = (value, max) => {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length > max ? text.slice(0, max) + '…' : text;
};

export default function ReasoningBlock({ text, step = 0, live, mode = 'auto', lang = 'auto' }) {
  const defaultOpen = mode === 'none' ? true : mode === 'all' ? false : Boolean(live);
  const [open, setOpen] = useState(defaultOpen);
  const touched = useRef(false);
  const bodyRef = useRef(null);

  useEffect(() => { touched.current = false; }, [mode]);
  useEffect(() => {
    if (!touched.current) setOpen(defaultOpen);
  }, [defaultOpen]);

  useEffect(() => {
    const node = bodyRef.current;
    if (open && live && node) node.scrollTop = node.scrollHeight;
  }, [text, open, live]);

  const toggle = () => {
    touched.current = true;
    setOpen(v => !v);
  };

  return (
    <div className={`cx-think${open ? ' open' : ''}${live ? ' live' : ''}`}>
      <button type="button" className="cx-think-head" onClick={toggle}>
        <IconChevron />
        <span className={live ? 'cx-shimmer-text' : undefined}>
          {live ? t(lang, 'reasoning.live') : step ? t(lang, 'reasoning.step', { step }) : t(lang, 'reasoning.done')}
        </span>
      </button>
      {open ? (
        <div className="cx-think-body" ref={bodyRef}>{text}</div>
      ) : (
        <div className="cx-think-peek">{oneLine(text, 92)}</div>
      )}
    </div>
  );
}
