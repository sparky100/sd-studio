import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import HiddenDepsBadge from './HiddenDepsBadge.jsx';
import PinnedBadge from './PinnedBadge.jsx';
import PortBadge from './PortBadge.jsx';
import HiddenLinksBadge from './HiddenLinksBadge.jsx';
import t from '../../shared/tokens.js';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { IconGhost } from '../../shared/Icon.jsx';
import { formatNodeValue } from '../../shared/charts/formatValue.js';

export default function StockNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdStock.border };
  // A ghost of a stock is a value-only alias (ADR-043): it shows the name
  // and value and carries causal links, but no pipe ever attaches to it,
  // so its handles take no new connections (they stay so existing causal
  // links can still render against it).
  const isAlias = !!data.isGhost;

  // Compute tank fill level from global min/max (entire run, not rolling window)
  const rangeMin = data.scrubMin !== undefined ? data.scrubMin : (data.scrubHistory ? Math.min(...data.scrubHistory) : null);
  const rangeMax = data.scrubMax !== undefined ? data.scrubMax : (data.scrubHistory ? Math.max(...data.scrubHistory) : null);
  const tankFill = rangeMin !== null && rangeMax !== null && rangeMax > rangeMin && typeof data.scrubValue === 'number'
    ? Math.max(0, Math.min(100, ((data.scrubValue - rangeMin) / (rangeMax - rangeMin)) * 100))
    : null;
  // Heat color (UX-31/CR-41): how close the scrubbed value sits to either
  // extreme of this run's range — middle of the range reads as calm
  // (`accent`), either extreme reads as hot (`heatHigh`), lerped between
  // the two. Replaces a hard-coded, unthemed #ff4444..#44bb44 red/green
  // ramp — besides not tracking the theme at all, red vs green is the
  // classic protanopia/deuteranopia clash; tank-fill (the gradient below)
  // already encodes the same level redundantly via height, not just hue.
  // Opaque (a mix, not an alpha) so a glow behind the node — the replay's
  // loop-in-charge highlight — can't tint the water through it.
  const tankColor = t.lerpColor(d.sdStock.fill, d.sdStock.border, 0.4);
  const heatPct = tankFill !== null ? tankFill / 100 : 0.5;
  const heatBorder = tankFill !== null
    ? t.lerpColor(d.accent, d.heatHigh, Math.abs(heatPct - 0.5) * 2)
    : null;

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        width: '140px', minHeight: '60px',
        borderRadius: '6px',
        border: `2px ${isAlias ? 'dashed' : 'solid'} ${heatBorder ? heatBorder : (selected ? d.sdStock.border : d.sdStock.border + '60')}`,
        // Replay tank: the stock's level within this run's own min/max, a
        // clearly tinted fill topped by a 2px "water line" so the level
        // reads at a glance on a phone, not just a faint wash.
        background: tankFill !== null
          ? `linear-gradient(to top, ${tankColor} 0%, ${tankColor} calc(${tankFill}% - 1px), ${d.sdStock.border} calc(${tankFill}% - 1px), ${d.sdStock.border} calc(${tankFill}% + 1px), ${d.sdStock.fill} calc(${tankFill}% + 1px), ${d.sdStock.fill} 100%)`
          : d.sdStock.fill,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '6px 8px', boxSizing: 'border-box',
        boxShadow: selected ? `0 0 0 2px ${d.sdStock.border}, 0 0 12px ${d.sdStock.border}44` : 'none',
        opacity: isAlias ? 0.85 : 1,
        transition: 'border-color 0.15s, box-shadow 0.15s',
      }}
      title={data.description || (data.initialEquation && data.initialEquation !== '0' ? `= ${data.initialEquation}` : undefined)}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <HiddenDepsBadge hiddenDeps={data.hiddenDeps} onFocus={data.onFocusHiddenDeps} />
      <PinnedBadge isPinned={data.isPinned} />
      <PortBadge port={data.isGhost ? null : data.port} />
      <HiddenLinksBadge hidden={data.hiddenNeighbours} onShow={data.onShowHiddenNeighbours} />
      {isAlias && (
        <div
          data-testid="stock-value-alias-badge"
          title="Value alias — shows this stock's value; its flows stay connected to the original stock"
          style={{
            position: 'absolute', top: '-6px', right: '-6px', width: '16px', height: '16px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
            background: d.surfaceAlt, border: `1px solid ${d.sdStock.border}`, borderRadius: '50%', color: d.sdStock.text,
          }}
        ><IconGhost size={10} /></div>
      )}
      <Handle type="target" position={Position.Left} id="left" style={hs} isConnectable={!isAlias} />
      <Handle type="target" position={Position.Top} id="top" style={hs} isConnectable={!isAlias} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdStock.text, textTransform: 'uppercase', marginBottom: '2px', opacity: 0.7 }}>{NODE_LABELS.stock.badge}</div>
      <EditableLabel
        value={data.name || NODE_LABELS.stock.singular} placeholder={NODE_LABELS.stock.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        style={{ fontWeight: 600, fontSize: '13px', textAlign: 'center', color: d.text, lineHeight: 1.2, cursor: 'text' }}
      />
      {data.units && <div style={{ fontSize: '10px', color: d.textMuted, marginTop: '2px' }}>{data.units}</div>}
      {/* Replay footer is always laid out, even in Design with no run data,
          so adding values and sparklines in Run never changes this node's
          measured height/centre (and thus never tilts the pipes or shifts
          the row alignment the author arranged). */}
      <div
        data-testid="node-value-slot"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px', marginTop: '3px', height: '18px', flexShrink: 0 }}
      >
        {(typeof data.scrubValue === 'number' || data.scrubRange) && (
          <>
            <span data-testid="node-value" title={data.scrubRange?.title ?? (typeof data.scrubValue === 'number' ? data.scrubValue.toLocaleString() : undefined)} style={{ fontSize: '10px', fontWeight: 700, color: d.sdStock.text, background: tankFill !== null ? d.sdStock.fill : d.sdStock.border + '25', border: tankFill !== null ? `1px solid ${d.sdStock.border}55` : 'none', borderRadius: t.radius.full, padding: '1px 8px', position: 'relative' }}>{typeof data.scrubValue === 'number' ? formatNodeValue(data.scrubValue) : data.scrubRange.text}</span>
            {data.scrubTrend && (
              <span
                data-testid="stock-trend" aria-label={data.scrubTrend === 'up' ? 'Rising' : 'Falling'} title={data.scrubTrend === 'up' ? 'Rising' : 'Falling'}
                style={{ fontSize: '10px', lineHeight: 1, color: data.scrubTrend === 'up' ? d.accent : d.heatHigh }}
              >{data.scrubTrend === 'up' ? '▲' : '▼'}</span>
            )}
          </>
        )}
        {data.scrubHistory && data.scrubHistory.length >= 5 && (
          <svg width={40} height={16} viewBox="0 0 40 16" style={{ display: 'block', flexShrink: 0 }}>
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
      </div>
      <Handle type="source" position={Position.Right} id="right" style={hs} isConnectable={!isAlias} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} isConnectable={!isAlias} />
    </div>
  );
}
