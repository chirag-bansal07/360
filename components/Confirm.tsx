'use client';
import { useEffect } from 'react';

export default function Confirm({ title, text, action, onYes, onNo }: { title: string; text: string; action: string; onYes: () => void; onNo: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onNo(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  });
  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onNo()}>
      <div className="modal narrow" role="dialog" aria-modal="true" aria-label={title} style={{ color: 'var(--ink)' }}>
        <div className="modal-head">{title}</div>
        <div className="modal-body">{text}</div>
        <div className="modal-foot">
          <button className="btn" onClick={onNo} autoFocus>Cancel</button>
          <button className="btn danger" onClick={onYes}>{action}</button>
        </div>
      </div>
    </div>
  );
}
