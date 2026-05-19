import React from 'react'
import { getBezierPath, EdgeText } from '@xyflow/react'
import { colors } from '../../shared/tokens.js'

const EDGE_STYLE = {
  strokeWidth: 2,
  stroke: colors.gray600,
}

export default function CausalLinkEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  style = {},
  markerEnd,
  label,
  data,
  selected,
}) {
  const [edgePath] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
  })

  const polarity = data?.polarity || '+'
  const midX = (sourceX + targetX) / 2
  const midY = (sourceY + targetY) / 2

  const badgeColor = polarity === '+' ? colors.green600 : colors.red600
  const badgeText = polarity === '+' ? '+' : '−'

  return (
    <>
      <path
        id={id}
        className="react-flow__edge-path"
        d={edgePath}
        style={{
          ...EDGE_STYLE,
          ...style,
          stroke: selected ? colors.blue600 : EDGE_STYLE.stroke,
        }}
        markerEnd={markerEnd}
      />
      <g transform={`translate(${midX}, ${midY})`}>
        <circle
          cx="0"
          cy="0"
          r="10"
          fill={badgeColor}
          stroke={colors.white}
          strokeWidth="2"
          style={{ cursor: 'pointer' }}
        />
        <text
          textAnchor="middle"
          dominantBaseline="central"
          fill={colors.white}
          fontSize="14"
          fontWeight="bold"
          style={{ pointerEvents: 'none', userSelect: 'none' }}
        >
          {badgeText}
        </text>
      </g>
    </>
  )
}
