import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import PinnedBadge from './PinnedBadge.jsx';
import HiddenLinksBadge from './HiddenLinksBadge.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { IconGhost, IconTrendingUp } from '../../shared/Icon.jsx';

export default function TableFunctionNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdTable.border };

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      title={data.description || ((data.xyData || []).length > 0 ? `${(data.xyData || []).length} lookup points` : undefined)}
      style={{
        position: 'relative',
        // minHeight, not a fixed height -- see FlowNode.jsx's matching
        // comment. Fixed 38px radius: circle at 76x76, capsule (not egg) when
        // a long name wraps and growth makes it taller than wide.
        width: '76px', minHeight: '76px', borderRadius: '38px',
        border: `2px ${data.isGhost ? 'dashed' : 'solid'} ${selected ? d.sdTable.border : d.sdTable.border + '60'}`,
        background: d.sdTable.fill,
        display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
        textAlign: 'center', padding: '4px', boxSizing: 'border-box',
        boxShadow: selected ? `0 0 0 2px ${d.sdTable.border}, 0 0 12px ${d.sdTable.border}44` : 'none',
        opacity: data.isGhost ? 0.85 : 1,
        transition: 'border-color 0.15s, box-shadow 0.15s',
      }}
    >
      <PinnedBadge isPinned={data.isPinned} />
      <HiddenLinksBadge hidden={data.hiddenNeighbours} onShow={data.onShowHiddenNeighbours} />
      {data.isGhost && (
        <div
          title="Ghost variable — shares its table data with the primary instance"
          style={{
            position: 'absolute', top: '-6px', right: '-6px', width: '16px', height: '16px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
            background: d.surfaceAlt, border: `1px solid ${d.sdTable.border}`, borderRadius: '50%', color: d.sdTable.text,
          }}
        ><IconGhost size={10} /></div>
      )}
      <Handle type="target" position={Position.Left} id="left" style={hs} />
      <Handle type="target" position={Position.Top} id="top" style={hs} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdTable.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 }}>{NODE_LABELS.tableFunction.badge}</div>
      <div style={{ display: 'flex', color: d.sdTable.text }}><IconTrendingUp size={14} /></div>
      <EditableLabel
        value={data.name || 'Table'} placeholder="Table" onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        // Unlike the other three circle kinds, this label previously had
        // no maxWidth/wordBreak at all -- a long name just overflowed
        // horizontally with no wrap. Added here to match Constant's 58px
        // (the closer sibling by diameter -- 76px, same as this node --
        // rather than Flow/Auxiliary's 64px, which belongs to the larger
        // 84px circles). WebkitLineClamp caps growth at 3 lines, same as
        // the other three (see FlowNode.jsx's matching comment).
        style={{
          fontSize: '10px', fontWeight: 600, color: d.text, lineHeight: 1.2, cursor: 'text',
          maxWidth: '58px', wordBreak: 'break-word', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      />
      <Handle type="source" position={Position.Right} id="right" style={hs} />
      <Handle type="source" position={Position.Bottom} id="bottom" style={hs} />
    </div>
  );
}
