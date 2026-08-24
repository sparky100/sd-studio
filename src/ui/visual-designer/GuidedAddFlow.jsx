import { useEffect, useState } from 'react';
import t from '../shared/tokens.js';
import { useTheme } from '../shared/ThemeContext.jsx';
import { IconKindStock, IconKindFlow, IconKindAux, IconKindConstant } from '../shared/Icon.jsx';

const OPTIONS = {
  q1: [
    { kind: 'stock', icon: IconKindStock, title: 'It builds up or drains over time', desc: 'A Stock that holds its value — like a population, balance, or inventory level' },
    { kind: 'constant', icon: IconKindConstant, title: "It's a fixed value I set once", desc: 'A Constant parameter — a price, a percentage, a starting assumption' },
    { next: 'q2', icon: IconKindAux, title: 'It changes with the model', desc: 'A rate or value worked out from other variables' },
  ],
  q2: [
    { kind: 'flow', icon: IconKindFlow, title: 'It moves a Stock up or down', desc: 'A Flow — the rate that fills or drains a stock' },
    { kind: 'auxiliary', icon: IconKindAux, title: 'It gets worked out from other variables', desc: 'An Auxiliary — a percentage, a rate, a combination' },
  ],
  all: [
    { kind: 'stock', icon: IconKindStock, title: 'Stock' },
    { kind: 'flow', icon: IconKindFlow, title: 'Flow' },
    { kind: 'auxiliary', icon: IconKindAux, title: 'Auxiliary' },
    { kind: 'constant', icon: IconKindConstant, title: 'Constant' },
  ],
};

const COLOR = {
  stock: 'sdStock', flow: 'sdFlow', auxiliary: 'sdAux', constant: 'sdConstant',
};

const TITLES = {
  q1: 'What kind of variable are you adding?',
  q2: 'What does it do?',
  all: 'All variable types',
};

// UX-17: the two-question quiz is a genuine aid for a first-time user, but
// a tax on everyone after model #1 — "Show all four types" is one click,
// every single time, with nothing remembered. Persisting it here means the
// *next* open lands straight on the flat 4-kind list, skipping the quiz
// entirely, without NodePalette (or anything upstream) needing to know
// this preference exists.
const SHOW_ALL_KINDS_KEY = 'sd.pref.showAllKinds';

export default function GuidedAddFlow({ onAdd, onClose }) {
  const { C: d } = useTheme();
  const [step, setStep] = useState(() => {
    try { return localStorage.getItem(SHOW_ALL_KINDS_KEY) === 'true' ? 'all' : 'q1'; }
    catch { return 'q1'; }
  });

  useEffect(() => {
    const onKey = e => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function choose(option) {
    if (option.kind) { onAdd(option.kind); onClose(); return; }
    setStep(option.next);
  }

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, zIndex: t.zIndex.modal,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: d.overlay, pointerEvents: 'auto',
      }}
      role="presentation"
    >
      <div
        role="dialog" aria-modal="true" aria-label={TITLES[step]}
        onClick={e => e.stopPropagation()}
        style={{
          width: 380, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box',
          background: d.surface, border: `1px solid ${d.border}`, borderRadius: t.radius.lg,
          boxShadow: t.shadow.lg, padding: 20, display: 'flex', flexDirection: 'column', gap: 12,
        }}
      >
        <div style={{ fontSize: t.fontSize.base, fontWeight: t.fontWeight.semibold, color: d.text }}>{TITLES[step]}</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {OPTIONS[step].map((option, i) => (
            <button
              key={option.kind || option.next + i}
              onClick={() => choose(option)}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, textAlign: 'left',
                padding: '10px 12px', borderRadius: t.radius.md, cursor: 'pointer',
                background: d.surfaceAlt, border: `1px solid ${d.border}`,
                color: d.text, fontSize: t.fontSize.sm, transition: 'all 0.15s',
              }}
              onMouseEnter={e => { e.currentTarget.style.background = d.surfaceHover; e.currentTarget.style.borderColor = d.accent; }}
              onMouseLeave={e => { e.currentTarget.style.background = d.surfaceAlt; e.currentTarget.style.borderColor = d.border; }}
            >
              <span style={{ color: option.kind ? d[COLOR[option.kind]].border : d.textMuted, display: 'flex', flexShrink: 0 }}><option.icon size={18} /></span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <span style={{ fontWeight: t.fontWeight.medium }}>{option.title}</span>
                {option.desc && <span style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>{option.desc}</span>}
              </span>
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {step === 'q1' ? (
              <button
                onClick={() => {
                  try { localStorage.setItem(SHOW_ALL_KINDS_KEY, 'true'); } catch { /* storage unavailable */ }
                  setStep('all');
                }}
                style={linkStyle(d)}
              >Show all four types</button>
            ) : (
              <button onClick={() => setStep('q1')} style={linkStyle(d)}>Back</button>
            )}
          </div>
          <button onClick={onClose} style={linkStyle(d)}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function linkStyle(d) {
  return {
    background: 'none', border: 'none', padding: 0, cursor: 'pointer',
    color: d.accent, fontSize: t.fontSize.xs, fontWeight: t.fontWeight.medium,
  };
}
