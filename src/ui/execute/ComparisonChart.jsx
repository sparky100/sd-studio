import React, { useMemo } from 'react'
import { colors, typography, spacing } from '../shared/tokens.js'

const SCENARIO_COLORS = [
  '#2563EB', '#16A34A', '#DC2626', '#D97706', '#7C3AED',
  '#DB2777', '#0891B2', '#65A30D', '#A855F7', '#EA580C',
]

export default function ComparisonChart({ results, showDiff }) {
  const { data, xDomain, yDomain } = useMemo(() => {
    if (!results || results.length === 0) {
      return { data: [], xDomain: [0, 0], yDomain: [0, 0] }
    }

    const baseResult = results.find(r => r.scenarioName === 'Base case') || results[0]
    const baseSeries = baseResult?.timeSeries || []

    const allTimes = baseSeries.map(s => s.time)
    let minY = Infinity
    let maxY = -Infinity

    const datasets = results.map((result, idx) => {
      const color = SCENARIO_COLORS[idx % SCENARIO_COLORS.length]
      const isBase = result.scenarioName === 'Base case'

      const data = result.timeSeries.map(snapshot => {
        const stockValues = {}
        snapshot.stocks?.forEach(s => {
          stockValues[s.name] = s.value
          if (showDiff && baseResult) {
            const baseStock = baseSeries.find(bs => bs.time === snapshot.time)?.stocks?.find(bs => bs.name === s.name)
            if (baseStock) {
              stockValues[`${s.name}_diff`] = s.value - baseStock.value
            }
          }
          if (!showDiff) {
            if (s.value < minY) minY = s.value
            if (s.value > maxY) maxY = s.value
          }
        })
        return { time: snapshot.time, ...stockValues }
      })

      return {
        name: result.scenarioName,
        color,
        isBase,
        data,
      }
    })

    if (showDiff) {
      datasets.forEach(ds => {
        ds.data.forEach(d => {
          Object.keys(d).forEach(key => {
            if (key.endsWith('_diff')) {
              const val = d[key]
              if (val < minY) minY = val
              if (val > maxY) maxY = val
            }
          })
        })
      })
    }

    return {
      data: datasets,
      xDomain: [allTimes[0] || 0, allTimes[allTimes.length - 1] || 100],
      yDomain: [minY === Infinity ? 0 : minY, maxY === -Infinity ? 100 : maxY],
    }
  }, [results, showDiff])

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
        Run scenarios to see comparison chart
      </div>
    )
  }

  const chartWidth = 800
  const chartHeight = 400
  const padding = { top: 20, right: 120, bottom: 40, left: 60 }
  const plotWidth = chartWidth - padding.left - padding.right
  const plotHeight = chartHeight - padding.top - padding.bottom

  const xScale = (t) => padding.left + ((t - xDomain[0]) / (xDomain[1] - xDomain[0])) * plotWidth
  const yScale = (v) => padding.top + ((yDomain[1] - v) / (yDomain[1] - yDomain[0])) * plotHeight

  return (
    <div style={{ padding: spacing.lg }}>
      <svg width={chartWidth} height={chartHeight} style={{ display: 'block' }}>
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

        {/* Zero line for diff view */}
        {showDiff && yDomain[0] < 0 && yDomain[1] > 0 && (
          <line
            x1={padding.left}
            y1={yScale(0)}
            x2={chartWidth - padding.right}
            y2={yScale(0)}
            stroke={colors.gray400}
            strokeWidth={2}
          />
        )}

        {/* Data lines */}
        {data.map((dataset, idx) => {
          const key = Object.keys(dataset.data[0] || {}).find(k => k !== 'time' && !k.endsWith('_diff')) ||
                      Object.keys(dataset.data[0] || {}).find(k => k.endsWith('_diff'))
            
          if (!key) return null

          const points = dataset.data.map((d, i) => {
            const value = showDiff && key.endsWith('_diff') ? d[key] : d[key]
            return `${i === 0 ? 'M' : 'L'} ${xScale(d.time)} ${yScale(value)}`
          }).join(' ')

          return (
            <g key={dataset.name}>
              <path
                d={points}
                fill="none"
                stroke={dataset.color}
                strokeWidth={2}
                strokeDasharray={dataset.isBase ? 'none' : '5,5'}
              />
            </g>
          )
        })}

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
          y={chartHeight - 5}
          textAnchor="middle"
          fontSize={typography.fontSizeSm}
          fill={colors.gray600}
        >
          Time
        </text>

        {/* Legend */}
        <g transform={`translate(${chartWidth - padding.right + 15}, ${padding.top})`}>
          {data.map((dataset, idx) => (
            <g key={dataset.name} transform={`translate(0, ${idx * 24})`}>
              <line
                x1={0}
                y1={0}
                x2={20}
                y2={0}
                stroke={dataset.color}
                strokeWidth={2}
                strokeDasharray={dataset.isBase ? 'none' : '5,5'}
              />
              <text
                x={28}
                y={4}
                fontSize={typography.fontSizeXs}
                fill={colors.gray700}
              >
                {dataset.name}
              </text>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}
