import React from 'react'
import { Handle, Position } from '@xyflow/react'
import { sdColors, spacing, typography, radii } from '../../shared/tokens.js'

export default function StockNode({ data, selected }) {
  return (
    <div style={{
      width: '140px',
      height: '60px',
      borderRadius: radii.md,
      border: `2px solid ${sdColors.sdStock.border}`,
      backgroundColor: sdColors.sdStock.fill,
      padding: spacing.sm,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${sdColors.sdStock.border}` : 'none',
      boxSizing: 'border-box',
    }}>
      <Handle
        type="target"
        position={Position.Top}
        style={{ background: sdColors.sdStock.border }}
      />
      <span style={{
        fontFamily: typography.fontFamily,
        fontSize: typography.fontSizeSm,
        fontWeight: typography.fontWeightBold,
        color: typography.color || '#000',
        textAlign: 'center',
      }}>
        {data.name}
      </span>
      {data.units && (
        <span style={{
          fontFamily: typography.fontFamily,
          fontSize: typography.fontSizeXs,
          color: '#666',
          marginTop: '2px',
        }}>
          {data.units}
        </span>
      )}
      <Handle
        type="source"
        position={Position.Bottom}
        style={{ background: sdColors.sdStock.border }}
      />
    </div>
  )
}
