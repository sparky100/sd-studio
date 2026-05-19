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

function TextArea({ value, onChange, placeholder, rows = 3 }) {
  return (
    <textarea
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      style={{
        width: '100%',
        padding: '6px 8px',
        fontSize: typography.fontSizeSm,
        border: `1px solid ${colors.gray300}`,
        borderRadius: radii.sm,
        boxSizing: 'border-box',
        resize: 'vertical',
        fontFamily: typography.fontFamily,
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

function Checkbox({ checked, onChange, label }) {
  return (
    <label style={{
      display: 'flex',
      alignItems: 'center',
      fontSize: typography.fontSizeSm,
      cursor: 'pointer',
    }}>
      <input
        type="checkbox"
        checked={checked || false}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginRight: spacing.sm }}
      />
      {label}
    </label>
  )
}

function Dropdown({ value, onChange, options }) {
  return (
    <select
      value={value || ''}
      onChange={(e) => onChange(e.target.value || null)}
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

export default function InspectorPanel({ selectedId, selectedType, model, onChange }) {
  const updateModel = useCallback((updater) => {
    const newModel = typeof updater === 'function' ? updater({ ...model }) : { ...model, ...updater }
    onChange(newModel)
  }, [model, onChange])

  const updateItem = useCallback((arrayName, itemId, updates) => {
    const newModel = { ...model }
    newModel[arrayName] = (model[arrayName] || []).map(item =>
      item.id === itemId ? { ...item, ...updates } : item
    )
    onChange(newModel)
  }, [model, onChange])

  const getVariableOptions = useCallback(() => {
    const options = []
    ;(model.stocks || []).forEach(s => options.push({ value: s.id, label: `Stock: ${s.name}` }))
    ;(model.flows || []).forEach(f => options.push({ value: f.id, label: `Flow: ${f.name}` }))
    ;(model.auxiliaries || []).forEach(a => options.push({ value: a.id, label: `Aux: ${a.name}` }))
    ;(model.constants || []).forEach(c => options.push({ value: c.id, label: `Constant: ${c.name}` }))
    ;(model.tableFunctions || []).forEach(t => options.push({ value: t.id, label: `Table: ${t.name}` }))
    return options
  }, [model])

  if (!selectedType) {
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.gray50,
        fontSize: typography.fontSizeSm,
        color: colors.gray500,
      }}>
        Click a node to edit its properties.
      </div>
    )
  }

  if (selectedType === 'stock') {
    const stock = (model.stocks || []).find(s => s.id === selectedId)
    if (!stock) return null
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        overflowY: 'auto',
      }}>
        <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>Stock</h3>
        <InlineField label="Name">
          <TextInput
            value={stock.name}
            onChange={(v) => updateItem('stocks', selectedId, { name: v })}
          />
        </InlineField>
        <InlineField label="Units">
          <TextInput
            value={stock.units}
            onChange={(v) => updateItem('stocks', selectedId, { units: v })}
            placeholder="e.g., units, people, $"
          />
        </InlineField>
        <InlineField label="Initial Equation">
          <TextArea
            value={stock.initialEquation}
            onChange={(v) => updateItem('stocks', selectedId, { initialEquation: v })}
            placeholder="e.g., 100 or TIME * 0.1"
            rows={2}
          />
        </InlineField>
        <InlineField label="">
          <Checkbox
            checked={stock.nonNegative}
            onChange={(v) => updateItem('stocks', selectedId, { nonNegative: v })}
            label="Non-negative"
          />
        </InlineField>
        <InlineField label="Description">
          <TextArea
            value={stock.description}
            onChange={(v) => updateItem('stocks', selectedId, { description: v })}
            placeholder="Optional description"
            rows={3}
          />
        </InlineField>
      </div>
    )
  }

  if (selectedType === 'flow') {
    const flow = (model.flows || []).find(f => f.id === selectedId)
    if (!flow) return null
    const stockOptions = (model.stocks || []).map(s => ({ value: s.id, label: s.name }))
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        overflowY: 'auto',
      }}>
        <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>Flow</h3>
        <InlineField label="Name">
          <TextInput
            value={flow.name}
            onChange={(v) => updateItem('flows', selectedId, { name: v })}
          />
        </InlineField>
        <InlineField label="Units">
          <TextInput
            value={flow.units}
            onChange={(v) => updateItem('flows', selectedId, { units: v })}
            placeholder="e.g., units/time"
          />
        </InlineField>
        <InlineField label="Equation">
          <TextArea
            value={flow.equation}
            onChange={(v) => updateItem('flows', selectedId, { equation: v })}
            placeholder="e.g., stock * 0.1"
            rows={2}
          />
        </InlineField>
        <InlineField label="Source Stock">
          <Dropdown
            value={flow.sourceStockId}
            onChange={(v) => updateItem('flows', selectedId, { sourceStockId: v })}
            options={stockOptions}
          />
        </InlineField>
        <InlineField label="Destination Stock">
          <Dropdown
            value={flow.destStockId}
            onChange={(v) => updateItem('flows', selectedId, { destStockId: v })}
            options={stockOptions}
          />
        </InlineField>
        <InlineField label="">
          <Checkbox
            checked={flow.biflow}
            onChange={(v) => updateItem('flows', selectedId, { biflow: v })}
            label="Bidirectional flow"
          />
        </InlineField>
      </div>
    )
  }

  if (selectedType === 'auxiliary') {
    const aux = (model.auxiliaries || []).find(a => a.id === selectedId)
    if (!aux) return null
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        overflowY: 'auto',
      }}>
        <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>Auxiliary</h3>
        <InlineField label="Name">
          <TextInput
            value={aux.name}
            onChange={(v) => updateItem('auxiliaries', selectedId, { name: v })}
          />
        </InlineField>
        <InlineField label="Units">
          <TextInput
            value={aux.units}
            onChange={(v) => updateItem('auxiliaries', selectedId, { units: v })}
            placeholder="e.g., ratio, percent"
          />
        </InlineField>
        <InlineField label="Equation">
          <TextArea
            value={aux.equation}
            onChange={(v) => updateItem('auxiliaries', selectedId, { equation: v })}
            placeholder="e.g., a + b"
            rows={2}
          />
        </InlineField>
        <InlineField label="Description">
          <TextArea
            value={aux.description}
            onChange={(v) => updateItem('auxiliaries', selectedId, { description: v })}
            placeholder="Optional description"
            rows={3}
          />
        </InlineField>
      </div>
    )
  }

  if (selectedType === 'constant') {
    const constant = (model.constants || []).find(c => c.id === selectedId)
    if (!constant) return null
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        overflowY: 'auto',
      }}>
        <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>Constant</h3>
        <InlineField label="Name">
          <TextInput
            value={constant.name}
            onChange={(v) => updateItem('constants', selectedId, { name: v })}
          />
        </InlineField>
        <InlineField label="Units">
          <TextInput
            value={constant.units}
            onChange={(v) => updateItem('constants', selectedId, { units: v })}
            placeholder="e.g., years, percent"
          />
        </InlineField>
        <InlineField label="Value">
          <NumberInput
            value={constant.value}
            onChange={(v) => updateItem('constants', selectedId, { value: v })}
          />
        </InlineField>
        <InlineField label="Min">
          <NumberInput
            value={constant.min}
            onChange={(v) => updateItem('constants', selectedId, { min: v })}
          />
        </InlineField>
        <InlineField label="Max">
          <NumberInput
            value={constant.max}
            onChange={(v) => updateItem('constants', selectedId, { max: v })}
          />
        </InlineField>
        <InlineField label="Description">
          <TextArea
            value={constant.description}
            onChange={(v) => updateItem('constants', selectedId, { description: v })}
            placeholder="Optional description"
            rows={3}
          />
        </InlineField>
      </div>
    )
  }

  if (selectedType === 'tableFunction') {
    const tf = (model.tableFunctions || []).find(t => t.id === selectedId)
    if (!tf) return null
    const varOptions = getVariableOptions()
    return (
      <div style={{
        width: '300px',
        padding: spacing.md,
        borderLeft: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        overflowY: 'auto',
      }}>
        <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>Table Function</h3>
        <InlineField label="Name">
          <TextInput
            value={tf.name}
            onChange={(v) => updateItem('tableFunctions', selectedId, { name: v })}
          />
        </InlineField>
        <InlineField label="Input Variable">
          <Dropdown
            value={tf.inputVariableId}
            onChange={(v) => updateItem('tableFunctions', selectedId, { inputVariableId: v })}
            options={varOptions}
          />
        </InlineField>
        <InlineField label="Output Units">
          <TextInput
            value={tf.outputUnits}
            onChange={(v) => updateItem('tableFunctions', selectedId, { outputUnits: v })}
            placeholder="e.g., ratio"
          />
        </InlineField>
        <InlineField label="Interpolation">
          <Dropdown
            value={tf.interpolation || 'linear'}
            onChange={(v) => updateItem('tableFunctions', selectedId, { interpolation: v })}
            options={[
              { value: 'linear', label: 'Linear' },
              { value: 'step', label: 'Step' },
            ]}
          />
        </InlineField>
        <InlineField label="XY Data (JSON)">
          <TextArea
            value={JSON.stringify(tf.xyData || [], null, 2)}
            onChange={(v) => {
              try {
                const parsed = JSON.parse(v)
                updateItem('tableFunctions', selectedId, { xyData: parsed })
              } catch (e) {
                // Invalid JSON, don't update
              }
            }}
            placeholder='[{"x": 0, "y": 0}, {"x": 1, "y": 1}]'
            rows={5}
          />
        </InlineField>
      </div>
    )
  }

  return null
}
