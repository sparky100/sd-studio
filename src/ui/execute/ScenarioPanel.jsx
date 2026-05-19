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

function TextInput({ value, onChange, placeholder }) {
  return (
    <input
      type="text"
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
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

function NumberInput({ value, onChange }) {
  return (
    <input
      type="number"
      value={value ?? ''}
      onChange={(e) => onChange(parseFloat(e.target.value) || 0)}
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

export default function ScenarioPanel({ model, scenarios, onCreateScenario, onUpdateScenario, onDeleteScenario, onRunScenarios, selectedScenarioIds, onToggleScenario }) {
  const [editingId, setEditingId] = useState(null)
  const [newScenarioName, setNewScenarioName] = useState('')

  const constants = model.constants || []

  const handleCreate = useCallback(() => {
    if (!newScenarioName.trim()) return
    onCreateScenario({
      id: `scenario-${Date.now()}`,
      modelId: model.id,
      name: newScenarioName.trim(),
      overrides: {},
    })
    setNewScenarioName('')
  }, [newScenarioName, onCreateScenario, model.id])

  const handleUpdateOverride = useCallback((scenarioId, constantId, value) => {
    const scenario = scenarios.find(s => s.id === scenarioId)
    if (!scenario) return
    onUpdateScenario(scenarioId, {
      ...scenario,
      overrides: {
        ...scenario.overrides,
        [constantId]: value,
      },
    })
  }, [scenarios, onUpdateScenario])

  const selectedCount = selectedScenarioIds?.length || 0

  return (
    <div style={{
      width: '280px',
      borderLeft: `1px solid ${colors.gray200}`,
      backgroundColor: colors.white,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
    }}>
      <div style={{
        padding: spacing.md,
        borderBottom: `1px solid ${colors.gray200}`,
      }}>
        <h3 style={{ margin: `0 0 ${spacing.sm} 0`, fontSize: typography.fontSizeMd }}>Scenarios</h3>
        <div style={{ display: 'flex', gap: spacing.xs, marginBottom: spacing.sm }}>
          <TextInput
            value={newScenarioName}
            onChange={setNewScenarioName}
            placeholder="Scenario name"
          />
          <button
            onClick={handleCreate}
            style={{
              padding: `${spacing.xs} ${spacing.sm}`,
              fontSize: typography.fontSizeXs,
              backgroundColor: colors.blue600,
              color: colors.white,
              border: 'none',
              borderRadius: radii.sm,
              cursor: 'pointer',
            }}
          >
            + New
          </button>
        </div>
        {selectedCount >= 2 && (
          <button
            onClick={() => onRunScenarios(selectedScenarioIds)}
            style={{
              width: '100%',
              padding: `${spacing.sm}`,
              fontSize: typography.fontSizeSm,
              backgroundColor: colors.green600,
              color: colors.white,
              border: 'none',
              borderRadius: radii.sm,
              cursor: 'pointer',
              fontWeight: typography.fontWeightSemibold,
            }}
          >
            ▶ Run {selectedCount} Scenarios
          </button>
        )}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: spacing.sm }}>
        {scenarios.length === 0 ? (
          <div style={{ fontSize: typography.fontSizeXs, color: colors.gray400, padding: spacing.sm }}>
            No scenarios yet. Create one to compare different constant values.
          </div>
        ) : (
          scenarios.map(scenario => (
            <div
              key={scenario.id}
              style={{
                padding: spacing.sm,
                border: `1px solid ${colors.gray200}`,
                borderRadius: radii.sm,
                marginBottom: spacing.sm,
                backgroundColor: selectedScenarioIds?.includes(scenario.id) ? colors.blue500 + '15' : colors.white,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.xs }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={selectedScenarioIds?.includes(scenario.id) || false}
                    onChange={() => onToggleScenario(scenario.id)}
                  />
                  <span style={{ fontSize: typography.fontSizeSm, fontWeight: typography.fontWeightMedium }}>
                    {scenario.name}
                  </span>
                </label>
                <div style={{ display: 'flex', gap: spacing.xs }}>
                  <button
                    onClick={() => setEditingId(editingId === scenario.id ? null : scenario.id)}
                    style={{
                      padding: '2px 6px',
                      fontSize: typography.fontSizeXs,
                      backgroundColor: colors.gray200,
                      border: 'none',
                      borderRadius: radii.sm,
                      cursor: 'pointer',
                    }}
                  >
                    {editingId === scenario.id ? 'Done' : 'Edit'}
                  </button>
                  <button
                    onClick={() => onDeleteScenario(scenario.id)}
                    style={{
                      padding: '2px 6px',
                      fontSize: typography.fontSizeXs,
                      backgroundColor: colors.red500,
                      color: colors.white,
                      border: 'none',
                      borderRadius: radii.sm,
                      cursor: 'pointer',
                    }}
                  >
                    ×
                  </button>
                </div>
              </div>

              {editingId === scenario.id && (
                <div style={{ marginTop: spacing.sm, paddingTop: spacing.sm, borderTop: `1px solid ${colors.gray200}` }}>
                  {constants.map(c => (
                    <InlineField key={c.id} label={c.name}>
                      <NumberInput
                        value={scenario.overrides?.[c.id] ?? c.value}
                        onChange={(v) => handleUpdateOverride(scenario.id, c.id, v)}
                      />
                      <div style={{
                        fontSize: typography.fontSizeXs,
                        color: scenario.overrides?.[c.id] !== undefined ? colors.amber600 : colors.gray400,
                        marginTop: '2px',
                      }}>
                        {scenario.overrides?.[c.id] !== undefined ? `Override: ${scenario.overrides[c.id]}` : `Default: ${c.value}`}
                      </div>
                    </InlineField>
                  ))}
                </div>
              )}

              {Object.keys(scenario.overrides || {}).length > 0 && editingId !== scenario.id && (
                <div style={{ fontSize: typography.fontSizeXs, color: colors.amber600 }}>
                  {Object.keys(scenario.overrides).length} override(s)
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  )
}
