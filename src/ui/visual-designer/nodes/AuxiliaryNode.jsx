import React from 'react'
import { Handle, Position } from '@xyflow/react'
import { sdColors, spacing, typography } from '../../shared/tokens.js'

export default function AuxiliaryNode({ data, selected }) {
  const size = '80px'

  return (
    <div style={{
      width: size,
      height: size,
      borderRadius: '50%',
      border: `2px solid ${sdColors.sdAux.border}`,
      backgroundColor: sdColors.sdAux.fill,
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: selected ? `0 0 0 3px ${sdColors.sdAux.border}` : 'none',
      boxSizing: 'border-box',
      padding: spacing.sm,
    }}>
      <Handle
        type="source"
        position={Position.Top}
        style={{ background: sdColors.sdAux.border }}
      />
      <Handle
        type="source"
        position={Position.Right}
        style={{ background: sdColors.sdAux.border }}
      />
      <Handle
        type="source"
        position={Position.Bottom}
        style={{ background: sdColors.sdAux.border }}
      />
      <Handle
        type="source"
        position={Position.Left}
        style={{ background: sdColors.sdAux.border }}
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
    </div>
  )
}
