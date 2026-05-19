import React from 'react'
import { Handle, Position } from '@xyflow/react'
import { sdColors, spacing, typography } from '../../shared/tokens.js'

export default function FlowNode({ data, selected }) {
  const size = '48px'

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      border: `2px solid ${sdColors.sdFlow.border}`,
      backgroundColor: sdColors.sdFlow.fill,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${sdColors.sdFlow.border}` : 'none',
      boxSizing: 'border-box',
    }}>
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: sdColors.sdFlow.border }}
      />
      <span style={{
        fontFamily: typography.fontFamily,
        fontSize: typography.fontSizeXs,
        fontWeight: typography.fontWeightMedium,
        color: '#000',
        textAlign: 'center',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
        maxWidth: '100%',
      }}>
        {data.name}
      </span>
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: sdColors.sdFlow.border }}
      />
    </div>
  )
}
