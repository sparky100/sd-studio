import { useState } from 'react';
import { detectLoops } from '../../../engine/loops.js';
import { getSubscripts, elementsOfSubscripts, elementLabel } from '../../../engine/subscriptUtils.js';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { IconTarget } from '../../shared/Icon.jsx';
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
// Cached per model object: the Model tab asks for this list three times a
// render, and on a large model (hundreds of elements, thousands of backing
// links, loop detection) building it took about a second each time. Models
// are replaced, never mutated, on every edit, so a new object means new items.
const coverageCache = new WeakMap();

export function buildCoverageItems(model) {
  const cached = coverageCache.get(model);
  if (cached) return cached;
  const backingLinks = model.backingLinks || [];
  // Status by "targetType:targetId" in one pass, rather than filtering every
  // backing link for every element.
  const statusByKey = new Map();
  const elementStatusByKey = new Map();
  for (const a of backingLinks) {
    const key = `${a.targetType}:${a.targetId}`;
    if (a.recordType === 'evidence') statusByKey.set(key, 'evidenced');
    else if (!statusByKey.has(key)) statusByKey.set(key, 'assumed');
    if (a.element) {
      const elementKey = `${key}:${a.element}`;
      if (a.recordType === 'evidence') elementStatusByKey.set(elementKey, 'evidenced');
      else if (!elementStatusByKey.has(elementKey)) elementStatusByKey.set(elementKey, 'assumed');
    }
  }
  const statusOf = (targetType, id) => statusByKey.get(`${targetType}:${id}`) || 'unbacked';
  const rangeById = Object.fromEntries((model.subscriptRanges || []).map(r => [r.id, r]));
  const elementCoverageOf = (targetType, id, v) => {
    const subs = getSubscripts(v);
    if (subs.length === 0) return [];
    return elementsOfSubscripts(subs, rangeById).map(element => ({
      element,
      label: elementLabel(element),
      status: elementStatusByKey.get(`${targetType}:${id}:${element}`) || 'unbacked',
    }));
  };
  const allVars = [...(model.stocks || []), ...(model.flows || []), ...(model.auxiliaries || []), ...(model.constants || []), ...(model.tableFunctions || [])];
  const nameById = new Map(allVars.map(v => [v.id, v.name]));
  const nameOf = id => nameById.get(id) || 'Missing variable';
  const { reinforcing, balancing } = detectLoops(model);
  const items = [];

  for (const s of model.stocks || []) items.push({ id: s.id, targetType: 'stock', selectType: 'stock', label: s.name, status: statusOf('stock', s.id), elementCoverage: elementCoverageOf('stock', s.id, s) });
  for (const f of model.flows || []) items.push({ id: f.id, targetType: 'flow', selectType: 'flow', label: f.name, status: statusOf('flow', f.id), elementCoverage: elementCoverageOf('flow', f.id, f) });
  for (const a of model.auxiliaries || []) items.push({ id: a.id, targetType: 'variable', selectType: 'auxiliary', label: a.name, status: statusOf('variable', a.id), elementCoverage: elementCoverageOf('variable', a.id, a) });
  for (const c of model.constants || []) items.push({ id: c.id, targetType: 'variable', selectType: 'constant', label: c.name, status: statusOf('variable', c.id), elementCoverage: elementCoverageOf('variable', c.id, c) });
  for (const l of model.causalLinks || []) items.push({ id: l.id, targetType: 'causal_link', selectType: 'causalLink', label: `${nameOf(l.fromId)} → ${nameOf(l.toId)}`, status: statusOf('causal_link', l.id) });
  for (const r of model.referenceModes || []) items.push({ id: r.id, targetType: 'reference_mode', selectType: 'referenceMode', label: r.description || '(untitled reference mode)', status: statusOf('reference_mode', r.id) });
  for (const loop of [...reinforcing, ...balancing]) items.push({ id: loop.stableId, targetType: 'feedback_loop', selectType: 'feedbackLoop', label: `${loop.label} (${loop.type === 'R' ? 'reinforcing' : 'balancing'})`, status: statusOf('feedback_loop', loop.stableId) });

  coverageCache.set(model, items);
  return items;
}

// Evidence/assumption coverage audit — hidden in read-only mode. Two
// independent, combinable filters (target type, backing status) let you ask
// e.g. "reference modes that are assumption-only". See ADR-017. Used as the
// content of the Model tab's Coverage section (RightPanel.jsx's
// ModelTab.jsx) — this used to also render its own floating "Coverage" pill
// for a standalone mode nothing calls anymore (that mode lived here only
// for AnalysisPanel's `embedded` toggle, now retired along with
// AnalysisPanel itself), so that pill-button branch is gone; this always
// renders just the filters+list content now.
export function hasCoverageItems(model, includeLoops = true) { return buildCoverageItems(model).some(item => includeLoops || item.targetType !== 'feedback_loop'); }
export function unbackedCount(model, includeLoops = true) { return buildCoverageItems(model).filter(i => i.status === 'unbacked' && (includeLoops || i.targetType !== 'feedback_loop')).length; }
export function unbackedElementCount(model) {
  return buildCoverageItems(model).reduce((n, i) => n + (i.elementCoverage || []).filter(e => e.status === 'unbacked').length, 0);
}

export default function EvidenceCoveragePanel({ model, onSelect, onLocate, includeLoops = true }) {
  const { C: d } = useTheme();
  const [targetTypeFilter, setTargetTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const items = buildCoverageItems(model).filter(item => includeLoops || item.targetType !== 'feedback_loop');
  if (items.length === 0) return null;

  const filtered = items.filter(i =>
    (targetTypeFilter === 'all' || i.targetType === targetTypeFilter) &&
    (statusFilter === 'all' || i.status === statusFilter),
  );

  const selStyle = { padding: '4px 6px', fontSize: t.fontSize.xs, background: d.inputBg, border: `1px solid ${d.inputBorder}`, borderRadius: t.radius.sm, color: d.text };
  const statusColor = status => status === 'unbacked' ? d.danger : status === 'evidenced' ? d.success : d.warning;

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ display: 'flex', gap: t.space.xs, marginBottom: t.space.xs }}>
        <select value={targetTypeFilter} onChange={e => setTargetTypeFilter(e.target.value)} style={{ ...selStyle, flex: 1 }}>
          <option value="all">All types</option>
          {Object.entries(TARGET_TYPE_LABELS).filter(([value]) => includeLoops || value !== 'feedback_loop').map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} style={{ ...selStyle, flex: 1 }}>
          <option value="all">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      {filtered.length === 0 && <div style={{ fontSize: t.fontSize.xs, color: d.textMuted, padding: '4px 2px' }}>Nothing matches these filters.</div>}
      {/* role="button"/tabIndex/onKeyDown (Step 5's keyboard-access audit,
          design-panel-consolidation sprint): a plain onClick div is a dead
          end for a keyboard-only user — Enter/Space now do what a click
          would, matching CollapsibleSection's real <button> and
          ValidationPanel's own role="button" rows elsewhere in this app. */}
      {filtered.map(item => (
        <div key={`${item.targetType}:${item.id}`}>
          <div
            onClick={() => onSelect(item.id, item.selectType)}
            onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(item.id, item.selectType); } }}
            role="button" tabIndex={0}
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: t.space.xs,
              padding: '4px 6px', borderRadius: t.radius.sm, cursor: 'pointer', marginBottom: '2px',
            }}
          >
            {/* Tooltip on the NAME span specifically (there wasn't one here
                before — the row used to carry a type-label title instead,
                which wasn't useful once the panel can be as narrow as 300px
                and a long variable/link name genuinely clips). No title on
                the status pill — its own visible text already says the
                status, and a type-label tooltip there isn't worth the risk
                of colliding with an unrelated "Causal links"/etc. title
                elsewhere on the page. */}
            <span style={{ fontSize: t.fontSize.xs, color: d.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.label}>{item.label}</span>
            <span style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: '10px', fontWeight: t.fontWeight.bold, color: statusColor(item.status) }}>{STATUS_LABELS[item.status]}</span>
              {onLocate && ['stock', 'flow', 'auxiliary', 'constant', 'tableFunction'].includes(item.selectType) && (
                <button type="button" onClick={event => { event.stopPropagation(); onLocate(item.id, item.selectType); }}
                  onKeyDown={event => event.stopPropagation()}
                  aria-label="Locate on canvas" title="Locate on canvas"
                  style={{ background: 'none', border: 'none', padding: 0, margin: 0, display: 'flex', color: d.textMuted, cursor: 'pointer' }}>
                  <IconTarget size={12} />
                </button>
              )}
            </span>
          </div>
          {item.elementCoverage?.length > 1 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, padding: '0 6px 6px' }} aria-label={`${item.label} segments`}>
              {item.elementCoverage.map(ec => (
                <span
                  key={ec.element}
                  title={`${ec.label}: ${STATUS_LABELS[ec.status]}`}
                  style={{
                    fontSize: '10px', lineHeight: 1.2, padding: '1px 5px', borderRadius: t.radius.full,
                    color: statusColor(ec.status), background: `${statusColor(ec.status)}18`,
                    border: `1px solid ${statusColor(ec.status)}44`,
                  }}
                >{ec.label}</span>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
