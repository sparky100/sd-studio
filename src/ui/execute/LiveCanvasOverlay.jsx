import React, { useMemo } from 'react'
import { colors, typography, spacing, radii, sdColors } from '../shared/tokens.js'

export default function LiveCanvasOverlay({ model, currentTime, partialResult }) {
  const timeSeries = partialResult?.timeSeries || []
  const latestSnapshot = timeSeries.length > 0 ? timeSeries[timeSeries.length - 1] : null
  const previousSnapshot = timeSeries.length > 1 ? timeSeries[timeSeries.length - 2] : null

  const stockValues = useMemo(() => {
    const values = {}
    const changes = {}

    if (latestSnapshot?.stocks) {
      latestSnapshot.stocks.forEach(s => {
        values[s.id] = s.value
        if (previousSnapshot?.stocks) {
          const prev = previousSnapshot.stocks.find(ps => ps.id === s.id)
          if (prev) {
            changes[s.id] = s.value - prev.value
          }
        }
      })
    }

    return { values, changes }
  }, [latestSnapshot, previousSnapshot])

  const flowValues = useMemo(() => {
    const values = {}
    let maxFlow = 0

    timeSeries.forEach(snapshot => {
      if (snapshot?.flows) {
        snapshot.flows.forEach(f => {
          const absVal = Math.abs(f.value)
          if (absVal > maxFlow) maxFlow = absVal
          values[f.id] = f.value
        })
      }
    })

    return { values, maxFlow }
  }, [timeSeries])

  const getNodeColor = useCallback((node) => {
    if (node.type === 'stock') {
      const change = stockValues.changes[node.id]
      const baseColor = sdColors.sdStock.fill
      if (change !== undefined) {
        if (change > 0) return '#D5F5E3'
        if (change < 0) return '#FADBD8'
      }
      return baseColor
    }

    if (node.type === 'flow') {
      const flowVal = flowValues.values[node.id] || 0
      const maxFlow = flowValues.maxFlow || 1
      const intensity = Math.min(Math.abs(flowVal) / maxFlow, 1)

      if (flowVal < 0) {
        const r = Math.round(139 + (139 - 139) * intensity)
        const g = Math.round(0 + (0 - 0) * intensity)
        const b = Math.round(0 + (0 - 0) * intensity)
        return `rgb(${r}, ${g}, ${b})`
      }

      const baseR = 255, baseG = 255, baseB = 255
      const targetR = 30, targetG = 132, targetB = 73
      const r = Math.round(baseR + (targetR - baseR) * intensity)
      const g = Math.round(baseG + (targetG - baseG) * intensity)
      const b = Math.round(baseB + (targetB - baseB) * intensity)
      return `rgb(${r}, ${g}, ${b})`
    }

    return '#FFFFFF'
  }, [stockValues, flowValues])

  const getStockBadge = useCallback((stockId) => {
    const value = stockValues.values[stockId]
    if (value === undefined) return null
    return value.toFixed(2)
  }, [stockValues])

  const nodes = useMemo(() => {
    const allNodes = []

    ;(model.stocks || []).forEach(s => allNodes.push({ ...s, type: 'stock' }))
    ;(model.flows || []).forEach(f => allNodes.push({ ...f, type: 'flow' }))
    ;(model.auxiliaries || []).forEach(a => allNodes.push({ ...a, type: 'auxiliary' }))
    ;(model.constants || []).forEach(c => allNodes.push({ ...c, type: 'constant' }))
    ;(model.tableFunctions || []).forEach(t => allNodes.push({ ...t, type: 'tableFunction' }))

    return allNodes
  }, [model])

  return (
    <div style={{
      position: 'relative',
      width: '100%',
      height: '100%',
      backgroundColor: colors.gray50,
      overflow: 'auto',
    }}>
      <div style={{
        position: 'absolute',
        top: spacing.sm,
        left: spacing.sm,
        padding: `${spacing.xs} ${spacing.sm}`,
        backgroundColor: colors.white,
        border: `1px solid ${colors.gray200}`,
        borderRadius: radii.sm,
        fontSize: typography.fontSizeXs,
      }}>
        Live View — t = {currentTime.toFixed(2)}
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))',
        gap: spacing.md,
        padding: `${spacing.xxl} ${spacing.lg} ${spacing.lg}`,
      }}>
        {nodes.map(node => (
          <div
            key={node.id}
            style={{
              padding: spacing.md,
              backgroundColor: getNodeColor(node),
              border: `2px solid ${node.type === 'stock' ? sdColors.sdStock.border :
                node.type === 'flow' ? sdColors.sdFlow.border :
                node.type === 'auxiliary' ? sdColors.sdAux.border :
                node.type === 'constant' ? sdColors.sdConstant.border :
                sdColors.sdTable.border}`,
              borderRadius: radii.md,
              position: 'relative',
            }}
          >
            <div style={{
              fontSize: typography.fontSizeSm,
              fontWeight: typography.fontWeightSemibold,
              marginBottom: '4px',
            }}>
              {node.name}
            </div>
            {node.units && (
              <div style={{ fontSize: typography.fontSizeXs, color: colors.gray500 }}>
                {node.units}
              </div>
            )}
            {node.type === 'stock' && (
              <div style={{
                position: 'absolute',
                top: spacing.xs,
                right: spacing.xs,
                padding: '2px 6px',
                backgroundColor: stockValues.changes[node.id] > 0 ? colors.green500 :
                  stockValues.changes[node.id] < 0 ? colors.red500 : colors.gray400,
                color: colors.white,
                borderRadius: radii.sm,
                fontSize: typography.fontSizeXs,
                fontWeight: typography.fontWeightBold,
              }}>
                {getStockBadge(node.id)}
              </div>
            )}
            {node.type === 'flow' && (
              <div style={{
                position: 'absolute',
                top: spacing.xs,
                right: spacing.xs,
                fontSize: typography.fontSizeXs,
                color: colors.gray600,
              }}>
                {(flowValues.values[node.id] || 0).toFixed(2)}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
