import React from 'react'
import { Handle, Position } from '@xyflow/react'
import { sdColors, spacing, typography } from '../../shared/tokens.js'

function GraphIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M3 3v18h18" />
      <path d="M18 9l-5 5-4-4-6 6" />
    </svg>
  )
}

export default function TableFunctionNode({ data, selected }) {
  const size = '72px'

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      border: `2px solid ${sdColors.sdTable.border}`,
      backgroundColor: sdColors.sdTable.fill,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${sdColors.sdTable.border}` : 'none',
      boxSizing: 'border-box',
      padding: spacing.sm,
    }}>
      <Handle
        type="target"
        position={Position.Left}
        style={{ background: sdColors.sdTable.border }}
      />
      <div style={{
        color: sdColors.sdTable.border,
        marginBottom: '4px',
      }}>
        <GraphIcon />
      </div>
      <span style={{
        fontFamily: typography.fontFamily,
        fontSize: typography.fontSizeSm,
        fontWeight: typography.fontWeightMedium,
        color: '#000',
        textAlign: 'center',
      }}>
        {data.name}
      </span>
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: sdColors.sdTable.border }}
      />
    </div>
  )
}
