import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import PinnedBadge from './PinnedBadge.jsx';
import PortBadge from './PortBadge.jsx';
import HiddenLinksBadge from './HiddenLinksBadge.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { IconGhost } from '../../shared/Icon.jsx';
import { formatNodeValue } from '../../shared/charts/formatValue.js';

export default function AuxiliaryNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdAux.border };

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        // Fixed square bounds: auxiliary nodes are circles, and a long name
        // must not turn the box into an egg or capsule. The label clamps to
        // 3 lines (ellipsis + full tooltip) and the reserved replay footer
        // fits within the 84px diameter.
        width: '84px', height: '84px', borderRadius: '50%',
        border: `2px ${data.isGhost ? 'dashed' : 'solid'} ${selected ? d.sdAux.border : d.sdAux.border + '60'}`,
        background: d.sdAux.fill,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', padding: '5px', boxSizing: 'border-box',
        boxShadow: selected ? `0 0 0 2px ${d.sdAux.border}, 0 0 12px ${d.sdAux.border}44` : 'none',
        opacity: data.isGhost ? 0.85 : 1,
        transition: 'border-color 0.15s, box-shadow 0.15s',
      }}
      title={data.description || (data.equation && data.equation !== '0' ? `= ${data.equation}` : undefined) || data.name || undefined}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <PinnedBadge isPinned={data.isPinned} />
      <PortBadge port={data.isGhost ? null : data.port} />
      <HiddenLinksBadge hidden={data.hiddenNeighbours} onShow={data.onShowHiddenNeighbours} />
      {data.isGhost && (
        <div
          title="Ghost variable — shares its equation and value with the primary instance"
          style={{
            position: 'absolute', top: '-6px', right: '-6px', width: '16px', height: '16px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
            background: d.surfaceAlt, border: `1px solid ${d.sdAux.border}`, borderRadius: '50%', color: d.sdAux.text,
          }}
        ><IconGhost size={10} /></div>
      )}
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdAux.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 }}>{NODE_LABELS.auxiliary.badge}</div>
      <EditableLabel
        value={data.name || NODE_LABELS.auxiliary.singular} placeholder={NODE_LABELS.auxiliary.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        // WebkitLineClamp caps growth at 3 lines -- see FlowNode.jsx's
        // matching comment.
        style={{
          fontSize: '11px', fontWeight: 600, color: d.text, lineHeight: 1.2, cursor: 'text',
          maxWidth: '68px', wordBreak: 'break-word', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      />
      {/* Always-reserved footer slot - see StockNode/FlowNode: Design and Run
          nodes must keep identical bounds when run values appear. Sparkline
          shares this row so it cannot push the fixed circle taller. */}
      <div
        data-testid="node-value-slot"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '3px', marginTop: '2px', height: '14px', maxWidth: '100%', lineHeight: 1, flexShrink: 0 }}
      >
        {(typeof data.scrubValue === 'number' || data.scrubRange) && (
          <span data-testid="node-value" title={data.scrubRange?.title ?? (typeof data.scrubValue === 'number' ? data.scrubValue.toLocaleString() : undefined)} style={{ fontSize: '10px', fontWeight: 700, color: d.sdAux.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{typeof data.scrubValue === 'number' ? formatNodeValue(data.scrubValue) : data.scrubRange.text}</span>
        )}
        {data.scrubHistory && data.scrubHistory.length >= 5 && (
          <svg width={26} height={10} viewBox="0 0 40 14" preserveAspectRatio="none" style={{ display: 'block', flexShrink: 1, minWidth: 12 }}>
            {(() => {
              const vals = data.scrubHistory;
              const mn = Math.min(...vals);
              const mx = Math.max(...vals);
              const range = mx - mn || 1;
              const points = vals.map((v, i) => `${(i / (vals.length - 1)) * 40},${((mx - v) / range) * 12 + 1}`).join(' ');
              return <polyline points={points} fill="none" stroke={d.sdAux.border} strokeWidth={1.5} />;
            })()}
          </svg>
        )}
      </div>
      <Handle type="source" position={Position.Right} id="right" style={hs} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} />
    </div>
  );
}
