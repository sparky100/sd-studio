import React from 'react'
import { Handle, Position } from '@xyflow/react'
import { sdColors, spacing, typography } from '../../shared/tokens.js'

export default function ConstantNode({ data, selected }) {
  const size = '72px'

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      border: `2px dashed ${sdColors.sdConstant.border}`,
      backgroundColor: sdColors.sdConstant.fill,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${sdColors.sdConstant.border}` : 'none',
      boxSizing: 'border-box',
      padding: spacing.sm,
    }}>
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: sdColors.sdConstant.border }}
      />
      <span style={{
        fontFamily: typography.fontFamily,
        fontSize: typography.fontSizeSm,
        fontWeight: typography.fontWeightMedium,
        color: '#000',
        textAlign: 'center',
      }}>
        {data.name}
      </span>
      <span style={{
        fontFamily: typography.fontFamily,
        fontSize: typography.fontSizeXs,
        fontWeight: typography.fontWeightBold,
        color: '#000',
        marginTop: '2px',
      }}>
        {data.value}
      </span>
    </div>
  )
}
