import { useState } from 'react';
import t from '../shared/tokens.js';

// Describe's opening message for an existing model. It used to be the whole
// modelSummary() text dumped into one chat bubble (a wall of names and a
// long description); this card shows the name, a clamped description, and
// counts that expand into the lists on demand. Rendered from the live model,
// so it stays current as the model changes.

export const MODEL_SUMMARY_KIND = 'modelSummary';
const LEGACY_PREFIX = 'This model currently has:';

// Chats saved before the card existed stored the text dump instead.
export function isModelSummaryMessage(m) {
  return m?.kind === MODEL_SUMMARY_KIND || (m?.role === 'assistant' && typeof m.content === 'string' && m.content.startsWith(LEGACY_PREFIX));
}

const DESCRIPTION_PREVIEW = 260;

// Long descriptions often carry a version log ("v2: … v3: …"); start each
// entry on its own paragraph so the expanded text is scannable.
export function descriptionParagraphs(text) {
  return String(text || '')
    .replace(/\s+(v\d+(?:\.\d+)*:)/g, '\n\n$1')
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);
}

function preview(text) {
  const s = String(text || '').trim();
  if (s.length <= DESCRIPTION_PREVIEW) return { text: s, truncated: false };
  const cut = s.slice(0, DESCRIPTION_PREVIEW);
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(' '));
  return { text: `${cut.slice(0, end > 120 ? end + 1 : DESCRIPTION_PREVIEW).trim()}…`, truncated: true };
}

const fmt = v => {
  const n = Number(v);
  return Number.isFinite(n) ? String(Number(n.toPrecision(6))) : String(v ?? '');
};

export default function ModelSummaryCard({ model, d }) {
  const [showFull, setShowFull] = useState(false);
  const [open, setOpen] = useState(null);

  const groups = [
    { key: 'stocks', label: 'stock', items: (model.stocks || []).map(s => ({ name: s.name, note: s.units ? `(${s.units})` : null })) },
    { key: 'flows', label: 'flow', items: (model.flows || []).map(f => ({ name: f.name })) },
    { key: 'auxiliaries', label: 'auxiliary', plural: 'auxiliaries', items: (model.auxiliaries || []).map(a => ({ name: a.name })) },
    { key: 'constants', label: 'constant', items: (model.constants || []).map(c => ({ name: c.name, note: `= ${fmt(c.value)}` })) },
    { key: 'goals', label: 'goal', items: (model.goals || []).map(g => ({ name: g.label || g.metric })) },
  ].filter(g => g.items.length > 0);

  const { text: short, truncated } = preview(model.description);
  const chip = active => ({
    border: `1px solid ${active ? d.accent : d.border}`, background: active ? d.accent + '18' : d.surface,
    color: active ? d.accent : d.text, borderRadius: '999px', padding: '2px 10px', fontSize: t.fontSize.xs,
    cursor: 'pointer', fontFamily: 'inherit',
  });
  const linkBtn = { border: 'none', background: 'none', padding: 0, color: d.accent, cursor: 'pointer', fontSize: t.fontSize.xs, fontFamily: 'inherit' };
  const openGroup = groups.find(g => g.key === open);

  return (
    <div data-testid="model-summary-card" style={{ display: 'flex', flexDirection: 'column', gap: t.space.sm }}>
      <div style={{ fontSize: t.fontSize.xs, color: d.textMuted }}>You’re editing</div>
      <div style={{ fontWeight: t.fontWeight.semibold, color: d.text }}>{model.name || 'This model'}</div>

      {model.description && (
        <div style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>
          {showFull
            ? descriptionParagraphs(model.description).map((p, i) => <p key={i} style={{ margin: i ? '6px 0 0' : 0 }}>{p}</p>)
            : <p style={{ margin: 0 }}>{short}</p>}
          {truncated && (
            <button type="button" style={{ ...linkBtn, marginTop: 4 }} onClick={() => setShowFull(v => !v)} aria-expanded={showFull}>
              {showFull ? 'Show less' : 'Show full description'}
            </button>
          )}
        </div>
      )}

      {groups.length > 0 && (
        <div role="group" aria-label="Model contents" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
          {groups.map(g => {
            const n = g.items.length;
            const word = n === 1 ? g.label : (g.plural || `${g.label}s`);
            return (
              <button key={g.key} type="button" aria-expanded={open === g.key} onClick={() => setOpen(o => (o === g.key ? null : g.key))} style={chip(open === g.key)}>
                {`${n} ${word}`}
              </button>
            );
          })}
        </div>
      )}

      {openGroup && (
        <ul data-testid="model-summary-list" style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexWrap: 'wrap', gap: '4px 12px', fontSize: t.fontSize.xs }}>
          {openGroup.items.map((it, i) => (
            <li key={i} style={{ color: d.text }}>
              {it.name}{it.note && <span style={{ color: d.textMuted }}> {it.note}</span>}
            </li>
          ))}
        </ul>
      )}

      <div style={{ color: d.text, fontSize: t.fontSize.sm }}>How would you like to change it? Pick an idea below or describe it in your own words.</div>
    </div>
  );
}
