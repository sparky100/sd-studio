import React, { useState, useEffect, useCallback } from 'react'
import { spacing, typography, colors, radii } from './tokens.js'
import { getRun } from '../../db/models.js'
import { downloadHTMLReport } from '../../reports/htmlReportGenerator.js'

function formatDate(dateString) {
  const date = new Date(dateString)
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
}

function formatDateTime(dateString) {
  const date = new Date(dateString)
  return date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export default function SharedRunView({ runId }) {
  const [run, setRun] = useState(null)
  const [model, setModel] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    async function loadRun() {
      try {
        const { data, error } = await getRun(runId)
        
        if (error) {
          setError('Run not found')
          setLoading(false)
          return
        }

        if (!data) {
          setError('Run not found')
          setLoading(false)
          return
        }

        const modelData = data.model_snapshot
        if (!modelData) {
          setError('Model snapshot not available')
          setLoading(false)
          return
        }

        setRun(data)
        setModel(modelData)
        setLoading(false)
      } catch (e) {
        setError('Failed to load run')
        setLoading(false)
      }
    }

    loadRun()
  }, [runId])

  const handleDownloadReport = useCallback(() => {
    downloadHTMLReport(model, run, run.results)
  }, [run, model])

  if (loading) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        backgroundColor: colors.gray50,
      }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{
            width: '40px',
            height: '40px',
            border: `4px solid ${colors.gray300}`,
            borderTopColor: colors.blue600,
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            margin: '0 auto 16px',
          }} />
          <div style={{ fontSize: typography.fontSizeMd, color: colors.gray600 }}>
            Loading...
          </div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        height: '100vh',
        backgroundColor: colors.gray50,
      }}>
        <div style={{
          padding: spacing.xl,
          backgroundColor: colors.white,
          borderRadius: radii.lg,
          boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
          textAlign: 'center',
        }}>
          <div style={{ fontSize: typography.fontSizeXl, color: colors.red600, marginBottom: spacing.md }}>
            {error}
          </div>
          <a
            href="/"
            style={{
              color: colors.blue600,
              textDecoration: 'none',
              fontSize: typography.fontSizeSm,
            }}
          >
            Return to SD Studio
          </a>
        </div>
      </div>
    )
  }

  if (!run || !model) {
    return null
  }

  return (
    <div style={{ minHeight: '100vh', backgroundColor: colors.gray50 }}>
      {/* Header */}
      <div style={{
        backgroundColor: colors.white,
        borderBottom: `1px solid ${colors.gray200}`,
        padding: `${spacing.md} ${spacing.lg}`,
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}>
        <div>
          <a href="/" style={{ textDecoration: 'none' }}>
            <span style={{ fontSize: typography.fontSizeLg, fontWeight: typography.fontWeightBold, color: colors.blue600 }}>
              SD Studio
            </span>
          </a>
        </div>
        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: typography.fontSizeLg, fontWeight: typography.fontWeightSemibold }}>
            {model.name}
          </div>
          <div style={{ fontSize: typography.fontSizeSm, color: colors.gray600 }}>
            {run.run_label}
          </div>
          <div style={{ fontSize: typography.fontSizeXs, color: colors.gray500 }}>
            {formatDateTime(run.run_at)}
          </div>
        </div>
        <div>
          <span style={{
            display: 'inline-block',
            padding: `${spacing.xs} ${spacing.sm}`,
            backgroundColor: colors.blue600,
            color: colors.white,
            borderRadius: radii.sm,
            fontSize: typography.fontSizeXs,
          }}>
            SD Studio v{run.engine_version}
          </span>
        </div>
      </div>

      {/* Provenance Strip */}
      <div style={{
        backgroundColor: colors.amber500 + '20',
        borderBottom: `1px solid ${colors.amber500 + '40'}`,
        padding: `${spacing.sm} ${spacing.lg}`,
      }}>
        <div style={{ fontSize: typography.fontSizeXs, color: colors.amber600 }}>
          <strong>Run ID:</strong> {run.id} · <strong>Seed:</strong> {run.base_seed} · <strong>PRNG:</strong> {run.prn_algorithm} · <strong>Engine:</strong> {run.engine_version}
        </div>
      </div>

      {/* Main Content */}
      <div style={{ maxWidth: '900px', margin: '0 auto', padding: spacing.xl }}>
        {/* Narrative Section */}
        {run.narrative_text && (
          <section style={{ marginBottom: spacing.xxl }}>
            <h2 style={{ fontSize: typography.fontSizeXl, color: colors.navy, marginBottom: spacing.md }}>
              What this analysis shows
            </h2>
            <div style={{
              fontSize: typography.fontSizeSm,
              lineHeight: 1.8,
              color: colors.gray700,
              whiteSpace: 'pre-wrap',
            }}>
              {run.narrative_text}
            </div>
          </section>
        )}

        {/* Model Description Section */}
        {run.model_description_text && (
          <section style={{ marginBottom: spacing.xxl }}>
            <h2 style={{ fontSize: typography.fontSizeXl, color: colors.navy, marginBottom: spacing.md }}>
              About this model
            </h2>
            <div style={{
              fontSize: typography.fontSizeSm,
              lineHeight: 1.8,
              color: colors.gray700,
              whiteSpace: 'pre-wrap',
            }}>
              {run.model_description_text}
            </div>
          </section>
        )}

        {/* Results Section */}
        <section style={{ marginBottom: spacing.xxl }}>
          <h2 style={{ fontSize: typography.fontSizeXl, color: colors.navy, marginBottom: spacing.md }}>
            Results
          </h2>
          {run.results?.timeSeries && run.results.timeSeries.length > 0 && (
            <div style={{
              backgroundColor: colors.white,
              borderRadius: radii.md,
              padding: spacing.md,
              border: `1px solid ${colors.gray200}`,
            }}>
              <div style={{ fontSize: typography.fontSizeSm, color: colors.gray600 }}>
                <strong>Time steps:</strong> {run.results.timeSeries.length}<br />
                <strong>Stop time:</strong> {run.experiment_config?.stopTime || 'N/A'}<br />
                <strong>DT:</strong> {run.experiment_config?.dt || 'N/A'}<br />
                <strong>Integration method:</strong> {run.experiment_config?.integrationMethod || 'N/A'}
              </div>
            </div>
          )}
        </section>

        {/* Download Report Button */}
        <section style={{ marginBottom: spacing.xxl }}>
          <button
            onClick={handleDownloadReport}
            style={{
              padding: `${spacing.md} ${spacing.lg}`,
              fontSize: typography.fontSizeMd,
              fontWeight: typography.fontWeightSemibold,
              backgroundColor: colors.blue600,
              color: colors.white,
              border: 'none',
              borderRadius: radii.md,
              cursor: 'pointer',
            }}
          >
            Download Report
          </button>
        </section>
      </div>

      {/* Footer */}
      <div style={{
        borderTop: `1px solid ${colors.gray200}`,
        backgroundColor: colors.white,
        padding: `${spacing.md} ${spacing.lg}`,
        textAlign: 'center',
        fontSize: typography.fontSizeXs,
        color: colors.gray500,
      }}>
        Results generated with SD Studio · Reproducible from run record {run.id}
      </div>

      <style>{`
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}
