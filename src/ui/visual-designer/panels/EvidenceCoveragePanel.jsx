import { useState } from 'react';
import { detectLoops } from '../../../engine/loops.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';

// Exported so any UI attaching a backingLinks row (EvidenceCoveragePanel's
// own filter dropdown here, FormsEditor's Evidence/Assumptions tabs' "Add
// element" picker) can label a targetType consistently.
export const TARGET_TYPE_LABELS = {
  stock: NODE_LABELS.stock.plural, flow: NODE_LABELS.flow.plural, variable: 'Variables',
  causal_link: 'Causal links', reference_mode: 'Reference modes', feedback_loop: 'Feedback loops',
};
export const STATUS_LABELS = { unbacked: 'Unbacked', evidenced: 'Evidenced', assumed: 'Assumption-only' };

// Backing status for one (targetType, targetId) pair, derived from
// model.backingLinks — the single generic connector between evidence/
// assumption records and any target element. See ADR-017. Exported so the
// Table view (Design's spreadsheet tab) can reuse the exact same coverage
// logic for its "Documented" column instead of re-deriving it.
export function backingStatus(backingLinks, targetType, targetId) {
  const links = backingLinks.filter(a => a.targetType === targetType && a.targetId === targetId);
  if (links.length === 0) return 'unbacked';
  return links.some(a => a.recordType === 'evidence') ? 'evidenced' : 'assumed';
}

// Flattens every backable element in the model into one list, each carrying
// both its annotation-layer targetType (for filtering/backing lookup) and
// its canvas selectType/id (for clicking through to the Inspector) — a
// "variable" target covers both auxiliaries and constants, but each needs
// its own concrete selectType to open the right Inspector branch. Exported
// so FormsEditor's Evidence/Assumptions tabs can reuse the exact same
// backable-element list, both to label an existing backingLinks target
// (chip text) and to populate the "attach to element" picker.
export function buildCoverageItems(model) {
  const backingLinks = model.backingLinks || [];
  const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || [])];
  const nameOf = id => allVars.find(v => v.id === id)?.name || id;
  const { reinforcing, balancing } = detectLoops(model);
  const items = [];

  for (const s of model.stocks || []) items.push({ id: s.id, targetType: 'stock', selectType: 'stock', label: s.name, status: backingStatus(backingLinks, 'stock', s.id) });
  for (const f of model.flows || []) items.push({ id: f.id, targetType: 'flow', selectType: 'flow', label: f.name, status: backingStatus(backingLinks, 'flow', f.id) });
  for (const a of model.auxiliaries || []) items.push({ id: a.id, targetType: 'variable', selectType: 'auxiliary', label: a.name, status: backingStatus(backingLinks, 'variable', a.id) });
  for (const c of model.constants || []) items.push({ id: c.id, targetType: 'variable', selectType: 'constant', label: c.name, status: backingStatus(backingLinks, 'variable', c.id) });
  for (const l of model.causalLinks || []) items.push({ id: l.id, targetType: 'causal_link', selectType: 'causalLink', label: `${nameOf(l.fromId)} → ${nameOf(l.toId)}`, status: backingStatus(backingLinks, 'causal_link', l.id) });
  for (const r of model.referenceModes || []) items.push({ id: r.id, targetType: 'reference_mode', selectType: 'referenceMode', label: r.description || '(untitled reference mode)', status: backingStatus(backingLinks, 'reference_mode', r.id) });
  for (const loop of [...reinforcing, ...balancing]) items.push({ id: loop.stableId, targetType: 'feedback_loop', selectType: 'feedbackLoop', label: `${loop.label} (${loop.type === 'R' ? 'reinforcing' : 'balancing'})`, status: backingStatus(backingLinks, 'feedback_loop', loop.stableId) });

  return items;
}

// Floating evidence/assumption coverage audit — hidden in read-only mode.
// Two independent, combinable filters (target type, backing status) let you
// ask e.g. "reference modes that are assumption-only". See ADR-017.
// `embedded` renders the content block only (no pill button) — used by
// AnalysisPanel, which owns the shared "Analysis" pill.
export function hasCoverageItems(model) { return buildCoverageItems(model).length > 0; }
export function unbackedCount(model) { return buildCoverageItems(model).filter(i => i.status === 'unbacked').length; }

export default function EvidenceCoveragePanel({ model, onSelect, embedded = false }) {
  const { C: d } = useTheme();
  const [open, setOpen] = useState(false);
  const [targetTypeFilter, setTargetTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const items = buildCoverageItems(model);
  if (items.length === 0) return null;

  const unbacked = items.filter(i => i.status === 'unbacked').length;
  const filtered = items.filter(i =>
    (targetTypeFilter === 'all' || i.targetType === targetTypeFilter) &&
    (statusFilter === 'all' || i.status === statusFilter),
  );

  const selStyle = { padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text };
  const statusColor = status => status === 'unbacked' ? d.danger : status === 'evidenced' ? d.success : d.warning;

  const content = (
    <div
      style={{
        marginTop: embedded ? 0 : '4px', background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md,
        padding: t.space.sm, boxShadow: t.shadow.md, maxHeight: '360px', display: 'flex', flexDirection: 'column',
      }}
    >
      <div style={{ display: 'flex', gap: t.space.xs, marginBottom: t.space.xs }}>
        <select value={targetTypeFilter} onChange={e => setTargetTypeFilter(e.target.value)} style={{ ...selStyle, flex: 1 }}>
          <option value="all">All types</option>
          {Object.entries(TARGET_TYPE_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...selStyle, flex: 1 }}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      <div style={{ overflowY: 'auto' }}>
        {filtered.length === 0 && <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px 2px' }}>Nothing matches these filters.</div>}
        {filtered.map(item => (
          <div
            key={`${item.targetType}:${item.id}`}
            onClick={() => onSelect(item.id, item.selectType)}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.xs,
              padding: '4px 6px', borderRadius: t.radius.sm, cursor: 'pointer', marginBottom: '2px',
            }}
            title={TARGET_TYPE_LABELS[item.targetType]}
          >
            <span style={{ fontSize: t.fontSize.xs, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
            <span style={{ flexShrink: 0, fontSize: '10px', fontWeight: t.fontWeight.bold, color: statusColor(item.status) }}>{STATUS_LABELS[item.status]}</span>
          </div>
        ))}
      </div>
    </div>
  );

  if (embedded) return content;

  return (
    // maxWidth caps the expanded dropdown to ~4/5 of a phone-width canvas —
    // on desktop 280px is always the smaller side of the min(), so it's a
    // no-op there. `open` already defaults to false, so this panel starts
    // collapsed to just the "Coverage" pill on every viewport.
    <div style={{ flexShrink: 0, maxWidth: open ? 'min(280px, 82vw)' : undefined }}>
      <button
        onClick={() => setOpen(o => !o)}
        title="Evidence & assumption coverage"
        style={{
          display: 'flex', alignItems: 'center', gap: '6px', padding: '5px 10px', cursor: 'pointer',
          background: d.surfaceAlt, border: `1px solid ${d.border}`, borderRadius: t.radius.md, boxShadow: t.shadow.md,
          fontSize: t.fontSize.xs, fontWeight: t.fontWeight.semibold, color: d.textMuted,
        }}
      >
        <span style={{ letterSpacing: '0.06em', textTransform: 'uppercase' }}>Coverage</span>
        {unbacked > 0 && (
          <span style={{ padding: '1px 6px', borderRadius: t.radius.full, background: d.danger + '22', color: d.danger, fontWeight: t.fontWeight.bold }}>{unbacked} unbacked</span>
        )}
      </button>

      {open && content}
    </div>
  );
}
