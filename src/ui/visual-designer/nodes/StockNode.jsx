import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import HiddenDepsBadge from './HiddenDepsBadge.jsx';
import PinnedBadge from './PinnedBadge.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';

export default function StockNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdStock.border };

  // Compute tank fill level from global min/max (entire run, not rolling window)
  const rangeMin = data.scrubMin !== undefined ? data.scrubMin : (data.scrubHistory ? Math.min(...data.scrubHistory) : null);
  const rangeMax = data.scrubMax !== undefined ? data.scrubMax : (data.scrubHistory ? Math.max(...data.scrubHistory) : null);
  const tankFill = rangeMin !== null && rangeMax !== null && rangeMax > rangeMin && typeof data.scrubValue === 'number'
    ? Math.max(0, Math.min(100, ((data.scrubValue - rangeMin) / (rangeMax - rangeMin)) * 100))
    : null;
  // Heat color: extremes → red, middle → green
  const heatPct = tankFill !== null ? tankFill / 100 : 0.5;
  const heatBorder = tankFill !== null
    ? ['#ff4444','#ff6644','#ff8844','#44bb44','#44bb44','#ff8844','#ff6644','#ff4444'][Math.round(heatPct * 7)]
    : null;

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        width: '140px', minHeight: '60px',
        borderRadius: '6px',
        border: `2px solid ${heatBorder ? heatBorder : (selected ? d.sdStock.border : d.sdStock.border + '60')}`,
        background: tankFill !== null ? `linear-gradient(to top, ${d.sdStock.border}44 0%, ${d.sdStock.border}44 ${tankFill}%, ${d.sdStock.fill} ${tankFill}%, ${d.sdStock.fill} 100%)` : d.sdStock.fill,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '6px 8px', boxSizing: 'border-box',
        boxShadow: selected ? `0 0 0 2px ${d.sdStock.border}, 0 0 12px ${d.sdStock.border}44` : 'none',
        transition: 'border-color 0.15s, box-shadow 0.15s',
      }}
      title={data.description || (data.initialEquation && data.initialEquation !== '0' ? `= ${data.initialEquation}` : undefined)}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <HiddenDepsBadge hiddenDeps={data.hiddenDeps} onFocus={data.onFocusHiddenDeps} />
      <PinnedBadge isPinned={data.isPinned} />
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdStock.text, textTransform: 'uppercase', marginBottom: '2px', opacity: 0.7 }}>{NODE_LABELS.stock.badge}</div>
      <EditableLabel
        value={data.name || NODE_LABELS.stock.singular} placeholder={NODE_LABELS.stock.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        style={{ fontWeight: 600, fontSize: '13px', textAlign: 'center', color: d.text, lineHeight: 1.2, cursor: 'text' }}
      />
      {data.units && <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '2px' }}>{data.units}</div>}
      {typeof data.scrubValue === 'number' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '3px' }}>
          <span style={{ fontSize: '10px', fontWeight: 700, color: d.sdStock.text, background: d.sdStock.border + '25', borderRadius: t.radius.full, padding: '1px 8px' }}>{Math.round(data.scrubValue)}</span>
        </div>
      )}
      {data.scrubHistory && data.scrubHistory.length >= 5 && (
        <svg width={40} height={16} viewBox="0 0 40 16" style={{ marginTop: '2px', display: 'block' }}>
          {(() => {
            const vals = data.scrubHistory;
            const mn = Math.min(...vals);
            const mx = Math.max(...vals);
            const range = mx - mn || 1;
            const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 40},${((mx - v) / range) * 14 + 1}`).join(' ');
            return <polyline points={points} fill="none" stroke={d.sdStock.border} strokeWidth={1.5} />;
          })()}
        </svg>
      )}
      <Handle type="source" position={Position.Right} id="right" style={hs} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} />
    </div>
  );
}
