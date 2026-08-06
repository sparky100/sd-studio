import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import HiddenDepsBadge from './HiddenDepsBadge.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';

export default function FlowNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdFlow.border };

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        width: '84px', height: '84px', borderRadius: '50%',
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
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdFlow.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 }}>{NODE_LABELS.flow.badge}</div>
      <EditableLabel
        value={data.name || NODE_LABELS.flow.singular} placeholder={NODE_LABELS.flow.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        // maxWidth keeps long names wrapping *inside* the circle instead of
        // overflowing past it — the connection handles paint on top of any
        // overflow, silently swallowing the first/last few characters.
        style={{ fontSize: '10px', textAlign: 'center', color: d.sdFlow.text, fontWeight: 600, lineHeight: 1.15, cursor: 'text', maxWidth: '64px', wordBreak: 'break-word', overflowWrap: 'break-word' }}
      />
      {typeof data.scrubValue === 'number' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '3px', lineHeight: 1 }}>
          <span style={{ fontSize: '8px', fontWeight: 700, color: d.sdFlow.text }}>
            {Math.round(data.scrubValue)}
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
