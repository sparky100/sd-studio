import React, { useState } from 'react'
import { spacing, typography, colors, radii, shadows } from '../shared/tokens.js'
import { getReferenceModels } from '../../data/referenceModels.js'

const referenceModels = getReferenceModels()

function ModelCard({ model, isReference, onUse }) {
  return (
    <div
      style={{
        padding: spacing.md,
        border: `1px solid ${colors.gray200}`,
        borderRadius: radii.md,
        backgroundColor: colors.white,
        boxShadow: shadows.sm,
        marginBottom: spacing.md,
      }}
    >
      <h3 style={{ margin: `0 0 ${spacing.xs} 0`, fontSize: typography.fontSizeLg, color: colors.gray900 }}>
        {model.name}
      </h3>
      <p style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeSm, color: colors.gray600 }}>
        {model.description}
      </p>
      {isReference && (
        <button
          onClick={() => onUse(model)}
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
          Use this model
        </button>
      )}
    </div>
  )
}

export default function ModelLibrary({ onCreateModel, onUseReferenceModel }) {
  const [userModels, setUserModels] = useState([])
  const [showReference, setShowReference] = useState(false)

  const handleUseReference = (refModel) => {
    if (onUseReferenceModel) {
      onUseReferenceModel(refModel)
    }
  }

  return (
    <div style={{ padding: spacing.lg, maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg }}>
        <h1 style={{ margin: 0, fontSize: typography.fontSize2Xl, color: colors.gray900 }}>Model Library</h1>
        <button
          onClick={() => setShowReference(!showReference)}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            fontSize: typography.fontSizeBase,
            backgroundColor: showReference ? colors.gray600 : colors.gray100,
            color: colors.gray900,
            border: `1px solid ${colors.gray300}`,
            borderRadius: radii.md,
            cursor: 'pointer',
          }}
        >
          {showReference ? 'Hide Reference Models' : 'Browse Reference Models'}
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: spacing.lg }}>
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md }}>
            <h2 style={{ margin: 0, fontSize: typography.fontSizeXl, color: colors.gray800 }}>Your Models</h2>
            <button
              onClick={() => onCreateModel && onCreateModel()}
              style={{
                padding: `${spacing.xs} ${spacing.sm}`,
                fontSize: typography.fontSizeSm,
                backgroundColor: colors.green600,
                color: colors.white,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              + New Model
            </button>
          </div>
          {userModels.length === 0 ? (
            <p style={{ color: colors.gray500, fontSize: typography.fontSizeSm }}>
              No models yet. Create your first model or browse reference models.
            </p>
          ) : (
            userModels.map(model => (
              <ModelCard key={model.id} model={model} isReference={false} />
            ))
          )}
        </div>

        {showReference && (
          <div>
            <h2 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeXl, color: colors.gray800 }}>
              Reference Models
            </h2>
            <p style={{ color: colors.gray600, fontSize: typography.fontSizeSm, marginBottom: spacing.md }}>
              Canonical system dynamics models for learning and benchmarking.
            </p>
            {referenceModels.map(model => (
              <ModelCard
                key={model.id}
                model={model}
                isReference={true}
                onUse={handleUseReference}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
