import React, { useMemo } from 'react'
import { colors, typography, spacing } from '../shared/tokens.js'

function percentile(sorted, p) {
  const idx = (sorted.length - 1) * p
  const lower = Math.floor(idx)
  const upper = Math.ceil(idx)
  if (lower === upper) return sorted[lower]
  return sorted[lower] * (upper - idx) + sorted[upper] * (idx - lower)
}

export default function EnvelopeChart({ results, outputVariable, parameterName, config }) {
  const { xDomain, envelopeData } = useMemo(() => {
    if (!results || results.length === 0) {
      return { xDomain: [0, 0], envelopeData: [] }
    }

    const allTimes = results[0].timeSeries.map(s => s.time)
    const envelopeData = []

    for (let t = 0; t < allTimes.length; t++) {
      const time = allTimes[t]
      const valuesAtTime = results
        .map(r => {
          const snapshot = r.timeSeries[t]
          const stock = snapshot?.stocks?.find(s => s.name === outputVariable)
          return stock?.value ?? 0
        })
        .filter(v => v !== undefined && !isNaN(v))
        .sort((a, b) => a - b)

      if (valuesAtTime.length > 0) {
        envelopeData.push({
          time,
          min: valuesAtTime[0],
          p25: percentile(valuesAtTime, 0.25),
          p50: percentile(valuesAtTime, 0.50),
          p75: percentile(valuesAtTime, 0.75),
          max: valuesAtTime[valuesAtTime.length - 1],
        })
      }
    }

    const minY = Math.min(...envelopeData.map(d => d.min))
    const maxY = Math.max(...envelopeData.map(d => d.max))

    return {
      xDomain: [allTimes[0] || 0, allTimes[allTimes.length - 1] || 100],
      envelopeData,
      yDomain: [minY, maxY],
    }
  }, [results, outputVariable])

  if (!results || results.length === 0) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100%',
        color: colors.gray400,
        fontSize: typography.fontSizeSm,
      }}>
        Run sensitivity analysis to see envelope chart
      </div>
    )
  }

  const { yDomain } = useMemo(() => {
    const minY = Math.min(...envelopeData.map(d => d.min))
    const maxY = Math.max(...envelopeData.map(d => d.max))
    return { yDomain: [minY, maxY] }
  }, [envelopeData])

  const chartWidth = 800
  const chartHeight = 400
  const padding = { top: 40, right: 40, bottom: 50, left: 60 }
  const plotWidth = chartWidth - padding.left - padding.right
  const plotHeight = chartHeight - padding.top - padding.bottom

  const xScale = (t) => padding.left + ((t - xDomain[0]) / (xDomain[1] - xDomain[0])) * plotWidth
  const yScale = (v) => padding.top + ((yDomain[1] - v) / (yDomain[1] - yDomain[0])) * plotHeight

  const outerBand = envelopeData.map((d, i) =>
    `${i === 0 ? 'M' : 'L'} ${xScale(d.time)} ${yScale(d.max)}`
  ).concat(
    envelopeData.slice().reverse().map(d => `L ${xScale(d.time)} ${yScale(d.min)}`)
  ).join(' ')

  const innerBand = envelopeData.map((d, i) =>
    `${i === 0 ? 'M' : 'L'} ${xScale(d.time)} ${yScale(d.p75)}`
  ).concat(
    envelopeData.slice().reverse().map(d => `L ${xScale(d.time)} ${yScale(d.p25)}`)
  ).join(' ')

  const medianLine = envelopeData.map((d, i) =>
    `${i === 0 ? 'M' : 'L'} ${xScale(d.time)} ${yScale(d.p50)}`
  ).join(' ')

  return (
    <div style={{ padding: spacing.lg }}>
      <div style={{
        marginBottom: spacing.md,
        padding: spacing.sm,
        backgroundColor: colors.gray50,
        borderRadius: '8px',
        fontSize: typography.fontSizeSm,
        color: colors.gray600,
      }}>
        <strong>Sensitivity:</strong> {parameterName} from {config?.min} to {config?.max} ({config?.steps} steps)
      </div>

      <svg width={chartWidth} height={chartHeight} style={{ display: 'block' }}>
        {/* Title */}
        <text
          x={chartWidth / 2}
          y={20}
          textAnchor="middle"
          fontSize={typography.fontSizeMd}
          fontWeight={typography.fontWeightSemibold}
          fill={colors.gray700}
        >
          {outputVariable} vs {parameterName}
        </text>

        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
          const y = padding.top + ratio * plotHeight
          const value = yDomain[1] - ratio * (yDomain[1] - yDomain[0])
          return (
            <g key={ratio}>
              <line
                x1={padding.left}
                y1={y}
                x2={chartWidth - padding.right}
                y2={y}
                stroke={colors.gray200}
                strokeDasharray="4,4"
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={typography.fontSizeXs}
                fill={colors.gray500}
              >
                {value.toFixed(2)}
              </text>
            </g>
          )
        })}

        {/* Outer band (min-max) */}
        <path
          d={outerBand}
          fill={colors.blue600 + '20'}
          stroke="none"
        />

        {/* Inner band (p25-p75) */}
        <path
          d={innerBand}
          fill={colors.blue600 + '40'}
          stroke="none"
        />

        {/* Median line */}
        <path
          d={medianLine}
          fill="none"
          stroke={colors.blue600}
          strokeWidth={2}
        />

        {/* Axes */}
        <line
          x1={padding.left}
          y1={padding.top}
          x2={padding.left}
          y2={chartHeight - padding.bottom}
          stroke={colors.gray400}
        />
        <line
          x1={padding.left}
          y1={chartHeight - padding.bottom}
          x2={chartWidth - padding.right}
          y2={chartHeight - padding.bottom}
          stroke={colors.gray400}
        />

        {/* X-axis labels */}
        {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
          const x = padding.left + ratio * plotWidth
          const value = xDomain[0] + ratio * (xDomain[1] - xDomain[0])
          return (
            <text
              key={ratio}
              x={x}
              y={chartHeight - padding.bottom + 20}
              textAnchor="middle"
              fontSize={typography.fontSizeXs}
              fill={colors.gray500}
            >
              {value.toFixed(1)}
            </text>
          )
        })}

        {/* X-axis label */}
        <text
          x={chartWidth / 2}
          y={chartHeight - 10}
          textAnchor="middle"
          fontSize={typography.fontSizeSm}
          fill={colors.gray600}
        >
          Time
        </text>

        {/* Legend */}
        <g transform={`translate(${chartWidth - padding.right + 10}, ${padding.top + 40})`}>
          <rect x={0} y={0} width={100} height={70} fill={colors.white} stroke={colors.gray200} rx={4} />
          
          <rect x={8} y={10} width={16} height={10} fill={colors.blue600 + '40'} />
          <text x={30} y={19} fontSize={typography.fontSizeXs} fill={colors.gray700}>p25-p75</text>
          
          <rect x={8} y={28} width={16} height={10} fill={colors.blue600 + '20'} />
          <text x={30} y={37} fontSize={typography.fontSizeXs} fill={colors.gray700}>min-max</text>
          
          <line x1={8} y1={50} x2={24} y2={50} stroke={colors.blue600} strokeWidth={2} />
          <text x={30} y={54} fontSize={typography.fontSizeXs} fill={colors.gray700}>median</text>
        </g>
      </svg>
    </div>
  )
}
