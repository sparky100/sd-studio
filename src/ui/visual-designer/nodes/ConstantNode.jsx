import { Handle, Position } from '@xyflow/react';
import EditableLabel from './EditableLabel.jsx';
import ReferenceModeBadge from './ReferenceModeBadge.jsx';
import { useTheme } from '../../shared/ThemeContext.jsx';
import { formatConstantBadgeValue } from '../../shared/charts/formatValue.js';
import { NODE_LABELS } from '../../../shared/nodeLabels.js';
import { IconGhost } from '../../shared/Icon.jsx';

export default function ConstantNode({ data, selected }) {
  const { C: d } = useTheme();
  const hs = { background: d.sdConstant.border };
  const badgeValue = formatConstantBadgeValue(data.value);

  return (
    <div
      className={data.pulse ? 'sd-node-pulse' : undefined}
      style={{
        position: 'relative',
        // minHeight, not a fixed height -- see FlowNode.jsx's matching
        // comment.
        width: '76px', minHeight: '76px', borderRadius: '50%',
      // Already dashed by default (the constant-kind convention) — a ghost
      // instance gets the corner badge below plus a dimmer fill to
      // distinguish it, rather than a second dash style layered on top.
      border: `2px dashed ${selected ? d.sdConstant.border : d.sdConstant.border + '60'}`,
      background: d.sdConstant.fill,
      display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
      textAlign: 'center', padding: '4px', boxSizing: 'border-box',
      boxShadow: selected ? `0 0 0 2px ${d.sdConstant.border}` : 'none',
      opacity: data.isGhost ? 0.85 : 1,
      transition: 'border-color 0.15s, box-shadow 0.15s',
    }}
    title={data.description || (typeof data.value === 'number' ? `= ${data.value}` : undefined)}
    >
      <ReferenceModeBadge referenceMode={data.referenceMode} evidenceById={data.evidenceById} onSelect={data.onSelectReferenceMode} />
      <div style={{ fontSize: '9px', fontWeight: 'bold', letterSpacing: '0.08em', color: d.sdConstant.text, textTransform: 'uppercase', marginBottom: '1px', opacity: 0.7 }}>{NODE_LABELS.constant.badge}</div>
      {data.isGhost && (
        <div
          title="Ghost variable — shares its value with the primary instance"
          style={{
            position: 'absolute', top: '-6px', right: '-6px', width: '16px', height: '16px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1,
            background: d.surfaceAlt, border: `1px solid ${d.sdConstant.border}`, borderRadius: '50%', color: d.sdConstant.text,
          }}
        ><IconGhost size={10} /></div>
      )}
      <EditableLabel
        value={data.name || NODE_LABELS.constant.singular} placeholder={NODE_LABELS.constant.singular} onCommit={data.onRename} startEditing={data.startEditing} onEditingStarted={data.onEditingStarted}
        // WebkitLineClamp caps growth at 3 lines -- see FlowNode.jsx's
        // matching comment. The value line below is unaffected -- it
        // simply sits below however many lines the name wraps to.
        style={{
          fontSize: '10px', color: d.sdConstant.text, fontWeight: 600, lineHeight: 1.2, cursor: 'text',
          maxWidth: '58px', wordBreak: 'break-word', overflowWrap: 'break-word',
          display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      />
      {/* Long values are compacted via formatConstantBadgeValue (raw as
          typed while they fit, exponential past ~9 chars) and capped with a
          single-line ellipsis as a hard safety net, so a big number can
          never spill past the circle's border the way the old fixed-name
          circle used to. The full precision plus units stay one hover away
          in this line's own tooltip -- the canvas badge is at-a-glance
          reading, the Inspector is where you edit the real value. Non-scalar
          values (e.g. a subscripted constant's per-element object) omit the
          line entirely rather than render "[object Object]". */}
      {badgeValue !== null && (
        <div
          title={`= ${data.value}${data.units ? ` ${data.units}` : ''}`}
          style={{
            fontSize: '12px', fontWeight: 'bold', color: d.text, marginTop: '2px',
            maxWidth: '100%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          }}
        >{badgeValue}</div>
      )}
      <Handle type="source" position={Position.Top} id="top" style={hs} />
      <Handle type="source" position={Position.Right} id="right" style={hs} />
    </div>
  );
}
