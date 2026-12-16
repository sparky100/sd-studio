import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import HiddenDepsBadge from './HiddenDepsBadge.jsx';
import PinnedBadge from './PinnedBadge.jsx';
import PortBadge from './PortBadge.jsx';
import HiddenLinksBadge from './HiddenLinksBadge.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { formatNodeValue } from '../../shared/charts/formatValue.js';

// 2G3 (ADR-031/UX-01): the old renderer (an 84px circle, visually almost
// identical to an auxiliary — also an 84px circle, differing only by
// border color) is kept dormant behind this one flag rather than deleted,
// per the layout-safety analysis' own rollout plan — a visual regression
// in the new valve-on-pipe glyph is then a one-line revert (flip this to
// true) instead of resurrecting removed code from history. Delete this
// flag and ClassicFlowCircle below once the new glyph has shipped a full
// release with no regressions reported.
const CLASSIC_FLOW_GLYPH = false;

function ClassicFlowCircle({ data, selected, d, hs }) {
  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        width: '84px', minHeight: '84px', borderRadius: '50%',
        border: `2px solid ${selected ? d.sdFlow.border : d.sdFlow.border + '60'}`,
        background: d.sdFlow.fill,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '8px', boxSizing: 'border-box',
        boxShadow: selected ? `0 0 0 2px ${d.sdFlow.border}, 0 0 12px ${d.sdFlow.border}44` : 'none',
        transition: 'border-color 0.15s, box-shadow 0.15s',
      }}
      title={data.description || (data.equation && data.equation !== '0' ? `= ${data.equation}` : undefined)}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <HiddenDepsBadge hiddenDeps={data.hiddenDeps} onFocus={data.onFocusHiddenDeps} />
      <PinnedBadge isPinned={data.isPinned} />
      <PortBadge port={data.isGhost ? null : data.port} />
      <HiddenLinksBadge hidden={data.hiddenNeighbours} onShow={data.onShowHiddenNeighbours} />
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdFlow.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 }}>{NODE_LABELS.flow.badge}</div>
      <EditableLabel
        value={data.name || NODE_LABELS.flow.singular} placeholder={NODE_LABELS.flow.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        style={{
          fontSize: '10px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, lineHeight: 1.15, cursor: 'text',
          maxWidth: '64px', wordBreak: 'break-word', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      />
      {(typeof data.scrubValue === 'number' || data.scrubRange) && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '3px', lineHeight: 1 }}>
          <span data-testid="node-value" title={data.scrubRange?.title ?? (typeof data.scrubValue === 'number' ? data.scrubValue.toLocaleString() : undefined)} style={{ fontSize: '8px', fontWeight: 700, color: d.sdFlow.text }}>
            {typeof data.scrubValue === 'number' ? formatNodeValue(data.scrubValue) : data.scrubRange.text}
          </span>
        </div>
      )}
      {data.scrubHistory && data.scrubHistory.length >= 5 && (
        <svg width={36} height={12} viewBox="0 0 36 12" style={{ marginTop: '1px', display: 'block' }}>
          {(() => {
            const vals = data.scrubHistory;
            const mn = Math.min(...vals);
            const mx = Math.max(...vals);
            const range = mx - mn || 1;
            const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 36},${((mx - v) / range) * 10 + 1}`).join(' ');
            return <polyline points={points} fill="none" stroke={d.sdFlow.border} strokeWidth={1.5} />;
          })()}
        </svg>
      )}
      <Handle type="source" position={Position.Right} id="right" style={hs} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} />
    </div>
  );
}

export default function FlowNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdFlow.border };

  if (CLASSIC_FLOW_GLYPH) return <ClassicFlowCircle data={data} selected={selected} d={d} hs={hs} />;

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        // Fixed width, minHeight (not fixed height) — same "grows to fit
        // instead of overflowing" pattern every other node kind uses; a
        // long name wraps under the valve and pushes the box taller
        // rather than spilling past its 88px width. NODE_SHAPES.flow
        // (nodeShapes.js) must match this base 88x76 exactly — see
        // FlowNode.measuredBounds.test.jsx's guardrail.
        width: '88px', minHeight: '76px', borderRadius: '6px',
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        padding: '4px', gap: '2px', boxSizing: 'border-box',
        // No permanent border/fill — the valve glyph below IS the node's
        // visual identity now (2G3), not a bordered box around it,
        // matching classic notation's bow-tie-on-a-pipe. Selection is a
        // soft highlight instead of a border-color swap, since there's no
        // border to swap.
        background: selected ? d.sdFlow.fill : 'transparent',
        boxShadow: selected ? `0 0 0 2px ${d.sdFlow.border}, 0 0 12px ${d.sdFlow.border}44` : 'none',
        transition: 'background 0.15s, box-shadow 0.15s',
      }}
      title={data.description || (data.equation && data.equation !== '0' ? `= ${data.equation}` : undefined)}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <HiddenDepsBadge hiddenDeps={data.hiddenDeps} onFocus={data.onFocusHiddenDeps} />
      <PinnedBadge isPinned={data.isPinned} />
      <PortBadge port={data.isGhost ? null : data.port} />
      <HiddenLinksBadge hidden={data.hiddenNeighbours} onShow={data.onShowHiddenNeighbours} />
      {/* target handles left/top match the old circle's -- unchanged, the
          shape change doesn't affect which sides are source vs target. */}
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      {/* The valve: a bow-tie (2B's IconKindFlow glyph, reused directly
          rather than duplicated) sitting on the pipe's own horizontal
          line. PipeFlowEdge.jsx's attachAxis: 'horizontal' hint
          (edgeGeometry.js) keeps a connected pipe's attachment on this
          SAME line regardless of the stock's exact vertical offset, so
          stock->valve->stock reads as one continuous straight pipe
          through it (2G1's near-straight pipes make this actually read
          as intended, rather than kinking at the valve). */}
      <svg
        width="44" height="32" viewBox="0 0 24 24" fill="none"
        stroke={d.sdFlow.border} strokeWidth={selected ? 2.5 : 2}
        strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}
        aria-hidden="true"
      >
        <line x1="1" y1="12" x2="23" y2="12" />
        <path d="M7 6 12 12 7 18Z" />
        <path d="M17 6 12 12 17 18Z" />
      </svg>
      <EditableLabel
        value={data.name || NODE_LABELS.flow.singular} placeholder={NODE_LABELS.flow.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        // WebkitLineClamp caps growth at 3 lines, same cap every other
        // node kind's label uses -- past it, truncates with an ellipsis
        // rather than dominating the canvas.
        style={{
          fontSize: '10px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, lineHeight: 1.15, cursor: 'text',
          maxWidth: '80px', wordBreak: 'break-word', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      />
      {/* Replay footer is always laid out, even in Design with no run data,
          so adding values/sparklines in Run never changes this node's
          measured height (keeps pipes horizontal and rows aligned). */}
      <div
        data-testid="node-value-slot"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px', height: '12px', lineHeight: 1, flexShrink: 0 }}
      >
        {(typeof data.scrubValue === 'number' || data.scrubRange) && (
          <span data-testid="node-value" title={data.scrubRange?.title ?? (typeof data.scrubValue === 'number' ? data.scrubValue.toLocaleString() : undefined)} style={{ fontSize: '8px', fontWeight: 700, color: d.sdFlow.text }}>
            {typeof data.scrubValue === 'number' ? formatNodeValue(data.scrubValue) : data.scrubRange.text}
          </span>
        )}
        {data.scrubHistory && data.scrubHistory.length >= 5 && (
          <svg width={36} height={12} viewBox="0 0 36 12" style={{ display: 'block', flexShrink: 0 }}>
            {(() => {
              const vals = data.scrubHistory;
              const mn = Math.min(...vals);
              const mx = Math.max(...vals);
              const range = mx - mn || 1;
              const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 36},${((mx - v) / range) * 10 + 1}`).join(' ');
              return <polyline points={points} fill="none" stroke={d.sdFlow.border} strokeWidth={1.5} />;
            })()}
          </svg>
        )}
      </div>
      <Handle type="source" position={Position.Right} id="right" style={hs} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} />
    </div>
  );
}
