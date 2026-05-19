import React, { useState } from 'react'
import { spacing, typography, colors, radii } from '../shared/tokens.js'

function TabButton({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: `${spacing.sm} ${spacing.md}`,
        fontSize: typography.fontSizeSm,
        fontWeight: active ? typography.fontWeightSemibold : typography.fontWeightNormal,
        border: 'none',
        borderBottom: active ? `2px solid ${colors.blue600}` : '2px solid transparent',
        backgroundColor: 'transparent',
        cursor: 'pointer',
        color: active ? colors.blue600 : colors.gray600,
      }}
    >
      {children}
    </button>
  )
}

function Section({ title, children, onAdd }) {
  return (
    <div style={{ marginBottom: spacing.lg }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: spacing.sm,
      }}>
        <h3 style={{ margin: 0, fontSize: typography.fontSizeMd }}>{title}</h3>
        {onAdd && (
          <button
            onClick={onAdd}
            style={{
              padding: `${spacing.xs} ${spacing.sm}`,
              fontSize: typography.fontSizeSm,
              backgroundColor: colors.blue600,
              color: colors.white,
              border: 'none',
              borderRadius: radii.sm,
              cursor: 'pointer',
            }}
          >
            + Add
          </button>
        )}
      </div>
      {children}
    </div>
  )
}

function VariableCard({ item, type, onChange, onDelete }) {
  const [expanded, setExpanded] = useState(false)

  const updateField = (field, value) => {
    onChange({ ...item, [field]: value })
  }

  return (
    <div style={{
      border: `1px solid ${colors.gray200}`,
      borderRadius: radii.md,
      padding: spacing.md,
      marginBottom: spacing.sm,
      backgroundColor: colors.white,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: typography.fontWeightSemibold }}>{item.name || `New ${type}`}</div>
          {item.units && (
            <div style={{ fontSize: typography.fontSizeXs, color: colors.gray500 }}>{item.units}</div>
          )}
        </div>
        <div>
          <button
            onClick={() => setExpanded(!expanded)}
            style={{
              padding: `${spacing.xs} ${spacing.sm}`,
              fontSize: typography.fontSizeXs,
              marginRight: spacing.sm,
              cursor: 'pointer',
            }}
          >
            {expanded ? 'Collapse' : 'Expand'}
          </button>
          <button
            onClick={onDelete}
            style={{
              padding: `${spacing.xs} ${spacing.sm}`,
              fontSize: typography.fontSizeXs,
              backgroundColor: colors.red500,
              color: colors.white,
              border: 'none',
              borderRadius: radii.sm,
              cursor: 'pointer',
            }}
          >
            Delete
          </button>
        </div>
      </div>
      {expanded && (
        <div style={{ marginTop: spacing.md }}>
          <div style={{ marginBottom: spacing.sm }}>
            <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Name</label>
            <input
              type="text"
              value={item.name || ''}
              onChange={(e) => updateField('name', e.target.value)}
              style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box' }}
            />
          </div>
          <div style={{ marginBottom: spacing.sm }}>
            <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Units</label>
            <input
              type="text"
              value={item.units || ''}
              onChange={(e) => updateField('units', e.target.value)}
              style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box' }}
            />
          </div>
          {(item.equation !== undefined) && (
            <div style={{ marginBottom: spacing.sm }}>
              <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Equation</label>
              <textarea
                value={item.equation || ''}
                onChange={(e) => updateField('equation', e.target.value)}
                rows={3}
                style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box', resize: 'vertical' }}
              />
            </div>
          )}
          {(item.initialEquation !== undefined) && (
            <div style={{ marginBottom: spacing.sm }}>
              <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Initial Equation</label>
              <textarea
                value={item.initialEquation || ''}
                onChange={(e) => updateField('initialEquation', e.target.value)}
                rows={2}
                style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box', resize: 'vertical' }}
              />
            </div>
          )}
          {(item.value !== undefined) && (
            <div style={{ marginBottom: spacing.sm }}>
              <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Value</label>
              <input
                type="number"
                value={item.value ?? ''}
                onChange={(e) => updateField('value', parseFloat(e.target.value) || 0)}
                style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box' }}
              />
            </div>
          )}
          {(item.nonNegative !== undefined) && (
            <div style={{ marginBottom: spacing.sm }}>
              <label style={{ display: 'flex', alignItems: 'center', fontSize: typography.fontSizeSm }}>
                <input
                  type="checkbox"
                  checked={item.nonNegative || false}
                  onChange={(e) => updateField('nonNegative', e.target.checked)}
                  style={{ marginRight: spacing.sm }}
                />
                Non-negative
              </label>
            </div>
          )}
          <div style={{ marginBottom: spacing.sm }}>
            <label style={{ display: 'block', fontSize: typography.fontSizeXs, marginBottom: '4px' }}>Description</label>
            <textarea
              value={item.description || ''}
              onChange={(e) => updateField('description', e.target.value)}
              rows={2}
              style={{ width: '100%', padding: '6px', fontSize: typography.fontSizeSm, boxSizing: 'border-box', resize: 'vertical' }}
            />
          </div>
        </div>
      )}
    </div>
  )
}

export default function FormsEditor({ model, onChange }) {
  const [activeTab, setActiveTab] = useState('stocks')

  const updateArrayItem = (arrayName, index, updatedItem) => {
    const newArray = [...(model[arrayName] || [])]
    newArray[index] = updatedItem
    onChange({ ...model, [arrayName]: newArray })
  }

  const deleteArrayItem = (arrayName, index) => {
    const newArray = [...(model[arrayName] || [])]
    newArray.splice(index, 1)
    onChange({ ...model, [arrayName]: newArray })
  }

  const addArrayItem = (arrayName, defaultItem) => {
    const newArray = [...(model[arrayName] || []), defaultItem]
    onChange({ ...model, [arrayName]: newArray })
  }

  const tabs = [
    { id: 'stocks', label: 'Stocks' },
    { id: 'flows', label: 'Flows' },
    { id: 'auxiliaries', label: 'Auxiliaries' },
    { id: 'constants', label: 'Constants' },
    { id: 'tableFunctions', label: 'Table Functions' },
    { id: 'causalLinks', label: 'Causal Links' },
  ]

  return (
    <div style={{ padding: spacing.lg }}>
      <div style={{ borderBottom: `1px solid ${colors.gray200}`, marginBottom: spacing.lg }}>
        {tabs.map(tab => (
          <TabButton
            key={tab.id}
            active={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </TabButton>
        ))}
      </div>

      {activeTab === 'stocks' && (
        <Section title="Stocks" onAdd={() => addArrayItem('stocks', { id: crypto.randomUUID(), name: 'New Stock', units: '', initialEquation: '0', nonNegative: true, description: '' })}>
          {(model.stocks || []).map((stock, i) => (
            <VariableCard
              key={stock.id}
              item={stock}
              type="Stock"
              onChange={(updated) => updateArrayItem('stocks', i, updated)}
              onDelete={() => deleteArrayItem('stocks', i)}
            />
          ))}
        </Section>
      )}

      {activeTab === 'flows' && (
        <Section title="Flows" onAdd={() => addArrayItem('flows', { id: crypto.randomUUID(), name: 'New Flow', units: '', equation: '', sourceStockId: null, destStockId: null, biflow: false })}>
          {(model.flows || []).map((flow, i) => (
            <VariableCard
              key={flow.id}
              item={flow}
              type="Flow"
              onChange={(updated) => updateArrayItem('flows', i, updated)}
              onDelete={() => deleteArrayItem('flows', i)}
            />
          ))}
        </Section>
      )}

      {activeTab === 'auxiliaries' && (
        <Section title="Auxiliaries" onAdd={() => addArrayItem('auxiliaries', { id: crypto.randomUUID(), name: 'New Auxiliary', units: '', equation: '', description: '' })}>
          {(model.auxiliaries || []).map((aux, i) => (
            <VariableCard
              key={aux.id}
              item={aux}
              type="Auxiliary"
              onChange={(updated) => updateArrayItem('auxiliaries', i, updated)}
              onDelete={() => deleteArrayItem('auxiliaries', i)}
            />
          ))}
        </Section>
      )}

      {activeTab === 'constants' && (
        <Section title="Constants" onAdd={() => addArrayItem('constants', { id: crypto.randomUUID(), name: 'New Constant', units: '', value: 0, min: null, max: null, description: '' })}>
          {(model.constants || []).map((c, i) => (
            <VariableCard
              key={c.id}
              item={c}
              type="Constant"
              onChange={(updated) => updateArrayItem('constants', i, updated)}
              onDelete={() => deleteArrayItem('constants', i)}
            />
          ))}
        </Section>
      )}

      {activeTab === 'tableFunctions' && (
        <Section title="Table Functions" onAdd={() => addArrayItem('tableFunctions', { id: crypto.randomUUID(), name: 'New Table Function', inputVariableId: null, outputUnits: '', xyData: [], interpolation: 'linear' })}>
          {(model.tableFunctions || []).map((tf, i) => (
            <VariableCard
              key={tf.id}
              item={tf}
              type="Table Function"
              onChange={(updated) => updateArrayItem('tableFunctions', i, updated)}
              onDelete={() => deleteArrayItem('tableFunctions', i)}
            />
          ))}
        </Section>
      )}

      {activeTab === 'causalLinks' && (
        <Section title="Causal Links">
          <div style={{ fontSize: typography.fontSizeSm, color: colors.gray500 }}>
            Causal links are automatically inferred from equation dependencies. Manual links can be added here in a future sprint.
          </div>
        </Section>
      )}
    </div>
  )
}
