import { useEffect, useMemo, useRef, useState } from 'react';
import { causalLinkBasis } from '../../engine/causalLinkBasis.js';
import InspectorPanel from '../visual-designer/InspectorPanel.jsx';
import { backingStatus } from '../visual-designer/panels/EvidenceCoveragePanel.jsx';
import ConfirmDialog from '../shared/ConfirmDialog.jsx';
import { useTheme } from '../shared/ThemeContext.jsx';
import t from '../shared/tokens.js';

export function causalLinkRows(model) {
  const variables = new Map(['stocks', 'flows', 'auxiliaries', 'constants', 'tableFunctions']
    .flatMap(key => model[key] || []).map(v => [v.id, v]));
  // Dangling backing references are not evidence coverage.
  const backing = (model.backingLinks || []).filter(bl =>
    (bl.recordType === 'evidence' ? model.evidence : bl.recordType === 'assumption' ? model.assumptions : [])
      ?.some(record => record.id === bl.recordId));
  return (model.causalLinks || []).map(link => {
    const source = variables.get(link.fromId), destination = variables.get(link.toId);
    const basis = causalLinkBasis(model, link);
    const coverage = backingStatus(backing, 'causal_link', link.id);
    return { link, from: source?.name || 'Missing source', to: destination?.name || 'Missing destination',
      relationship: link.polarity === '+' ? 'Positive' : link.polarity === '-' ? 'Negative' : 'Unspecified',
      basis, canShow: !!source && !!destination,
      status: basis.consistency === 'check' ? 'Check relationship' : coverage === 'unbacked' ? 'Needs evidence' : 'Supported',
      statusDetail: basis.consistency === 'check' ? basis.explanation
        : coverage === 'unbacked' ? 'No evidence or assumptions are attached. This is separate from equation consistency.'
          : coverage === 'assumed' ? 'Backed by an assumption. This does not establish equation consistency.'
            : 'Backed by evidence. This does not establish equation consistency.',
    };
  });
}

export default function CausalLinksTab({ model, onChange, selectedId, onInspect, onOpenDefine, onShowInDesign, isMobile }) {
  const { C: d } = useTheme();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [polarity, setPolarity] = useState('');
  const [status, setStatus] = useState('');
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const detailsRef = useRef(null);
  function revealDetails() {
    detailsRef.current?.focus({ preventScroll: true });
    detailsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  useEffect(() => { if (selectedId) revealDetails(); }, [selectedId]);
  const rows = useMemo(() => causalLinkRows(model), [model]);
  const shown = rows.filter(row => row.from.toLowerCase().includes(from.toLowerCase())
    && row.to.toLowerCase().includes(to.toLowerCase())
    && (!polarity || row.relationship === polarity) && (!status || row.status === status));
  const pending = rows.find(row => row.link.id === pendingDeleteId);
  const selected = rows.find(row => row.link.id === selectedId);
  const fieldStyle = { width: '100%', boxSizing: 'border-box', minHeight: 44, padding: '6px 8px', color: d.text, background: d.inputBg, border: `1px solid ${d.border}`, borderRadius: t.radius.sm };
  const buttonStyle = { minHeight: 44, padding: '6px 10px', color: d.accent, background: 'none', border: `1px solid ${d.border}`, borderRadius: t.radius.sm, cursor: 'pointer' };
  const cellStyle = { padding: t.space.sm, textAlign: 'left', verticalAlign: 'top', borderBottom: `1px solid ${d.border}`, overflowWrap: 'anywhere' };
  function actions(row) {
    return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
      <button style={buttonStyle} onClick={() => { if (selectedId === row.link.id) revealDetails(); else onInspect(row.link.id); }} aria-label={`Inspect ${row.from} to ${row.to}`}>Inspect</button>
      {onShowInDesign && <button style={buttonStyle} disabled={!row.canShow} title={!row.canShow ? 'An endpoint is missing' : undefined}
        onClick={() => onShowInDesign(row.link.id)} aria-label={`Show ${row.from} to ${row.to} in Design`}>Show in Design</button>}
      <button style={{ ...buttonStyle, color: d.danger }} onClick={() => setPendingDeleteId(row.link.id)} aria-label={`Delete ${row.from} to ${row.to}`}>Delete</button>
    </div>;
  }
  return <section aria-label="Causal Links" style={{ minWidth: 0, padding: t.space.sm, color: d.text }}>
    <p style={{ color: d.textMuted, fontSize: t.fontSize.sm }}>Inspect relationships independently of the diagram. Equation consistency and evidence coverage are checked separately.</p>
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: t.space.sm, marginBottom: t.space.sm }}>
      <label>From<input aria-label="Filter From" placeholder="Source name…" value={from} onChange={e => setFrom(e.target.value)} style={fieldStyle} /></label>
      <label>To<input aria-label="Filter To" placeholder="Destination name…" value={to} onChange={e => setTo(e.target.value)} style={fieldStyle} /></label>
      <label>Relationship<select aria-label="Filter relationship" value={polarity} onChange={e => setPolarity(e.target.value)} style={fieldStyle}>
        <option value="">All relationships</option>{['Positive', 'Negative', 'Unspecified'].map(value => <option key={value}>{value}</option>)}
      </select></label>
      <label>Status<select aria-label="Filter status" value={status} onChange={e => setStatus(e.target.value)} style={fieldStyle}>
        <option value="">All statuses</option>{['Supported', 'Needs evidence', 'Check relationship'].map(value => <option key={value}>{value}</option>)}
      </select></label>
    </div>
    <button style={buttonStyle} onClick={() => { setFrom(''); setTo(''); setPolarity(''); setStatus(''); }}>Clear filters</button>
    <p role="status">{shown.length} of {rows.length} relationships</p>
    {shown.length === 0 ? <p>{rows.length ? 'No relationships match these filters.' : 'No causal links yet.'}</p>
      : isMobile ? <div style={{ display: 'grid', gap: t.space.sm }}>
        {shown.map(row => <article key={row.link.id} aria-label={`${row.from} to ${row.to}`} style={{ border: `1px solid ${d.border}`, borderRadius: t.radius.md, padding: t.space.sm, overflowWrap: 'anywhere' }}>
          <dl style={{ marginTop: 0 }}>{[['From', row.from], ['To', row.to], ['Relationship', row.relationship], ['Status', row.status], ['Basis', row.basis.label]].map(([label, value]) => <div key={label}><dt style={{ color: d.textMuted }}>{label}</dt><dd style={{ marginLeft: 0, marginBottom: 8 }} title={label === 'Status' ? row.statusDetail : undefined}>{value}</dd></div>)}</dl>
          {actions(row)}
        </article>)}
      </div> : <table aria-label="Causal Links" style={{ width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', fontSize: t.fontSize.sm }}>
        <thead><tr>{['From', 'To', 'Relationship', 'Status', 'Basis', 'Actions'].map(label => <th key={label} scope="col" style={{ ...cellStyle, width: label === 'Actions' ? '24%' : undefined }}>{label}</th>)}</tr></thead>
        <tbody>{shown.map(row => <tr key={row.link.id}>
          <td style={cellStyle}>{row.from}</td><td style={cellStyle}>{row.to}</td><td style={cellStyle}>{row.relationship}</td>
          <td style={cellStyle} title={row.statusDetail}>{row.status}</td><td style={cellStyle}>{row.basis.label}</td><td style={cellStyle}>{actions(row)}</td>
        </tr>)}</tbody>
      </table>}
    {selected && <div ref={detailsRef} role="region" aria-label="Causal link details" tabIndex={-1} style={{ marginTop: t.space.lg, border: `1px solid ${d.border}`, borderRadius: t.radius.md }}>
      <button style={buttonStyle} onClick={() => onInspect(null)}>Close link details</button>
      <p style={{ padding: '0 12px', color: d.textMuted }} title={selected.statusDetail}>{selected.status}: {selected.statusDetail}</p>
      <InspectorPanel selectedId={selected.link.id} selectedType="causalLink" model={model} onChange={onChange}
        onSwitchToForms={onOpenDefine} onRequestDeleteLink={setPendingDeleteId} inDefine isMobile={isMobile} />
    </div>}
    {pending && <ConfirmDialog title="Delete causal link?" confirmLabel="Delete" danger onClose={() => setPendingDeleteId(null)}
      onConfirm={() => {
        onChange({ ...model, causalLinks: (model.causalLinks || []).filter(link => link.id !== pending.link.id),
          backingLinks: (model.backingLinks || []).filter(bl => !(bl.targetType === 'causal_link' && bl.targetId === pending.link.id)) });
        if (selectedId === pending.link.id) onInspect(null);
      }}>
      <p>Delete the relationship from {pending.from} to {pending.to}?</p>
      <p>The source and destination formulas will stay unchanged. Associated evidence and assumption records will be kept; their attachments to this link will be removed.</p>
      {pending.basis.locations.length > 0 && <p>This equation dependency may be recreated if its formula is edited or causal links are rebuilt.</p>}
    </ConfirmDialog>}
  </section>;
}
