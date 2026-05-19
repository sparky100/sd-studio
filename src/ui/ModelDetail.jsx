import React, { useState } from 'react'
import { spacing, typography, colors, radii } from './shared/tokens.js'
import { useModelHistory } from './shared/useModelHistory.js'
import FormsEditor from './editors/FormsEditor.jsx'
import VisualDesigner from './visual-designer/VisualDesigner.jsx'
import AIDesigner from './ai-designer/AIDesigner.jsx'

function ValidationPanel({ errors, warnings, onAcknowledgeWarnings }) {
  if (!errors?.length && !warnings?.length) {
    return (
      <div style={{
        padding: spacing.md,
        backgroundColor: colors.green500 + '20',
        borderBottom: `1px solid ${colors.gray200}`,
        fontSize: typography.fontSizeSm,
        color: colors.green600,
      }}>
        Model validation passed. No errors or warnings.
      </div>
    )
  }

  return (
    <div style={{ borderBottom: `1px solid ${colors.gray200}` }}>
      {errors?.map((err, i) => (
        <div
          key={`error-${i}`}
          style={{
            padding: spacing.sm,
            backgroundColor: colors.red500 + '20',
            color: colors.red600,
            fontSize: typography.fontSizeSm,
          }}
        >
          <strong>Error:</strong> {err}
        </div>
      ))}
      {warnings?.map((warn, i) => (
        <div
          key={`warning-${i}`}
          style={{
            padding: spacing.sm,
            backgroundColor: colors.amber500 + '20',
            color: colors.amber600,
            fontSize: typography.fontSizeSm,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span><strong>Warning:</strong> {warn}</span>
          {onAcknowledgeWarnings && (
            <button
              onClick={onAcknowledgeWarnings}
              style={{
                padding: `${spacing.xs} ${spacing.sm}`,
                fontSize: typography.fontSizeXs,
                backgroundColor: colors.amber600,
                color: colors.white,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              Acknowledge
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default function ModelDetail({ model, onChange, onBack }) {
  const {
    model: historyModel,
    pushChange,
    undo,
    redo,
    canUndo,
    canRedo,
  } = useModelHistory(model)

  const [mode, setMode] = useState('forms')
  const [validation, setValidation] = useState({ errors: [], warnings: [] })
  const [warningsAcknowledged, setWarningsAcknowledged] = useState(false)

  const handleModelChange = (updatedModel) => {
    pushChange(updatedModel)
    onChange(updatedModel)
  }

  const handleUndo = () => {
    const previousModel = undo()
    if (previousModel) {
      onChange(previousModel)
    }
  }

  const handleRedo = () => {
    const nextModel = redo()
    if (nextModel) {
      onChange(nextModel)
    }
  }

  const handleBack = () => {
    setMode('list')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        padding: `${spacing.md} ${spacing.lg}`,
        borderBottom: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: spacing.md }}>
          <button
            onClick={onBack}
            style={{
              padding: `${spacing.xs} ${spacing.sm}`,
              fontSize: typography.fontSizeSm,
              backgroundColor: colors.gray200,
              border: 'none',
              borderRadius: radii.sm,
              cursor: 'pointer',
            }}
          >
            ← Back
          </button>
          <h2 style={{ margin: 0, fontSize: typography.fontSizeLg }}>{historyModel.name || 'Untitled Model'}</h2>
        </div>
          <div style={{ display: 'flex', gap: spacing.sm }}>
            <button
              onClick={handleUndo}
              disabled={!canUndo}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                backgroundColor: canUndo ? colors.gray200 : colors.gray100,
                color: canUndo ? colors.gray700 : colors.gray400,
                border: 'none',
                borderRadius: radii.sm,
                cursor: canUndo ? 'pointer' : 'not-allowed',
              }}
            >
              Undo
            </button>
            <button
              onClick={handleRedo}
              disabled={!canRedo}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                backgroundColor: canRedo ? colors.gray200 : colors.gray100,
                color: canRedo ? colors.gray700 : colors.gray400,
                border: 'none',
                borderRadius: radii.sm,
                cursor: canRedo ? 'pointer' : 'not-allowed',
              }}
            >
              Redo
            </button>
            <div style={{ width: '1px', backgroundColor: colors.gray200, margin: '0 4px' }} />
            <button
              onClick={() => setMode('forms')}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                fontWeight: mode === 'forms' ? typography.fontWeightSemibold : typography.fontWeightNormal,
                backgroundColor: mode === 'forms' ? colors.blue600 : colors.gray200,
                color: mode === 'forms' ? colors.white : colors.gray700,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              Forms
            </button>
            <button
              onClick={() => setMode('visual')}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                fontWeight: mode === 'visual' ? typography.fontWeightSemibold : typography.fontWeightNormal,
                backgroundColor: mode === 'visual' ? colors.blue600 : colors.gray200,
                color: mode === 'visual' ? colors.white : colors.gray700,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              Visual
            </button>
            <button
              onClick={() => setMode('ai')}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                fontWeight: mode === 'ai' ? typography.fontWeightSemibold : typography.fontWeightNormal,
                backgroundColor: mode === 'ai' ? colors.blue600 : colors.gray200,
                color: mode === 'ai' ? colors.white : colors.gray700,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              AI
            </button>
          </div>
      </div>

      <ValidationPanel
        errors={validation.errors}
        warnings={validation.warnings}
        onAcknowledgeWarnings={warningsAcknowledged ? null : () => setWarningsAcknowledged(true)}
      />

      <div style={{ flex: 1, overflow: 'hidden' }}>
        {mode === 'forms' ? (
          <FormsEditor model={historyModel} onChange={handleModelChange} />
        ) : mode === 'visual' ? (
          <VisualDesigner model={historyModel} onChange={handleModelChange} />
        ) : (
          <AIDesigner model={historyModel} onChange={handleModelChange} userId={null} />
        )}
      </div>
    </div>
  )
}
