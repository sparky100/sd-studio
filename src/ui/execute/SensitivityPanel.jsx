import React, { useState, useCallback } from 'react'
import { spacing, typography, colors, radii } from '../shared/tokens.js'

function InlineField({ label, children }) {
  return (
    <div style={{ marginBottom: spacing.sm }}>
      <label style={{
        display: 'block',
        fontSize: typography.fontSizeXs,
        fontWeight: typography.fontWeightMedium,
        color: colors.gray600,
        marginBottom: '4px',
      }}>
        {label}
      </label>
      {children}
    </div>
  )
}

function TextInput({ value, onChange, placeholder, type = 'text' }) {
  return (
    <input
      type={type}
      value={value ?? ''}
      onChange={(e) => onChange(type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value)}
      placeholder={placeholder}
      style={{
        width: '100%',
        padding: '6px 8px',
        fontSize: typography.fontSizeSm,
        border: `1px solid ${colors.gray300}`,
        borderRadius: radii.sm,
        boxSizing: 'border-box',
      }}
    />
  )
}

function Dropdown({ value, onChange, options }) {
  return (
    <select
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: '100%',
        padding: '6px 8px',
        fontSize: typography.fontSizeSm,
        border: `1px solid ${colors.gray300}`,
        borderRadius: radii.sm,
        boxSizing: 'border-box',
      }}
    >
      <option value="">— Select —</option>
      {options.map(opt => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  )
}

export default function SensitivityPanel({ model, onRunSensitivity, isRunning }) {
  const [config, setConfig] = useState({
    parameterId: '',
    min: 0,
    max: 1,
    steps: 5,
    outputVariable: '',
  })

  const constants = model.constants || []
  const stocks = model.stocks || []

  const constantOptions = constants.map(c => ({ value: c.id, label: c.name }))
  const stockOptions = stocks.map(s => ({ value: s.name, label: s.name }))

  const handleRun = useCallback(() => {
    if (!config.parameterId || !config.outputVariable) return
    onRunSensitivity({
      ...config,
      min: parseFloat(config.min),
      max: parseFloat(config.max),
      steps: parseInt(config.steps, 10),
    })
  }, [config, onRunSensitivity])

  const selectedConstant = constants.find(c => c.id === config.parameterId)

  return (
    <div style={{
      padding: spacing.lg,
      borderBottom: `1px solid ${colors.gray200}`,
      backgroundColor: colors.white,
    }}>
      <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>
        Sensitivity Analysis
      </h3>

      <InlineField label="Parameter to vary">
        <Dropdown
          value={config.parameterId}
          onChange={(v) => setConfig({ ...config, parameterId: v })}
          options={constantOptions}
        />
      </InlineField>

      <div style={{ display: 'flex', gap: spacing.sm }}>
        <InlineField label="Min value">
          <TextInput
            type="number"
            value={config.min}
            onChange={(v) => setConfig({ ...config, min: v })}
            placeholder="Min"
          />
        </InlineField>
        <InlineField label="Max value">
          <TextInput
            type="number"
            value={config.max}
            onChange={(v) => setConfig({ ...config, max: v })}
            placeholder="Max"
          />
        </InlineField>
        <InlineField label="Steps">
          <TextInput
            type="number"
            value={config.steps}
            onChange={(v) => setConfig({ ...config, steps: Math.max(2, Math.min(50, v)) })}
            placeholder="2-50"
          />
        </InlineField>
      </div>

      <InlineField label="Output variable to analyze">
        <Dropdown
          value={config.outputVariable}
          onChange={(v) => setConfig({ ...config, outputVariable: v })}
          options={stockOptions}
        />
      </InlineField>

      {selectedConstant && (
        <div style={{
          padding: spacing.sm,
          backgroundColor: colors.gray50,
          borderRadius: radii.sm,
          marginBottom: spacing.md,
          fontSize: typography.fontSizeXs,
          color: colors.gray600,
        }}>
          Current value: {selectedConstant.value}
          {config.min <= selectedConstant.value && selectedConstant.value <= config.max ? (
            <span style={{ color: colors.green600, marginLeft: spacing.sm }}>✓ within range</span>
          ) : (
            <span style={{ color: colors.amber600, marginLeft: spacing.sm }}>⚠ outside range</span>
          )}
        </div>
      )}

      <button
        onClick={handleRun}
        disabled={isRunning || !config.parameterId || !config.outputVariable}
        style={{
          width: '100%',
          padding: spacing.sm,
          fontSize: typography.fontSizeSm,
          fontWeight: typography.fontWeightSemibold,
          backgroundColor: isRunning || !config.parameterId || !config.outputVariable
            ? colors.gray300
            : colors.blue600,
          color: colors.white,
          border: 'none',
          borderRadius: radii.md,
          cursor: isRunning || !config.parameterId || !config.outputVariable
            ? 'not-allowed'
            : 'pointer',
        }}
      >
        {isRunning ? 'Running...' : 'Run Sensitivity'}
      </button>

      <div style={{
        marginTop: spacing.md,
        padding: spacing.sm,
        backgroundColor: colors.gray50,
        borderRadius: radii.sm,
        fontSize: typography.fontSizeXs,
        color: colors.gray500,
      }}>
        <strong>Method:</strong> One-at-a-time (OAT)<br />
        Varies one constant while holding others at base values.
        Runs {config.steps || 0} simulations in parallel.
      </div>
    </div>
  )
}
