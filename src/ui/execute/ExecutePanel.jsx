import React, { useState, useCallback } from 'react'
import { spacing, typography, colors, radii } from '../shared/tokens.js'
import { useSimulation } from './useSimulation.js'
import LiveCanvasOverlay from './LiveCanvasOverlay.jsx'
import ScenarioPanel from './ScenarioPanel.jsx'
import SensitivityPanel from './SensitivityPanel.jsx'
import ComparisonChart from './ComparisonChart.jsx'
import EnvelopeChart from './EnvelopeChart.jsx'

const SPEED_SETTINGS = {
  slow: { label: 'Slow', batchSize: 1 },
  normal: { label: 'Normal', batchSize: 10 },
  fast: { label: 'Fast', batchSize: 50 },
  instant: { label: 'Instant', batchSize: null },
}

export default function ExecutePanel({ model, onRunComplete }) {
  const {
    isRunning,
    isPaused,
    currentTime,
    partialResult,
    progress,
    run,
    runAnimated,
    pause,
    resume,
    step,
    reset,
  } = useSimulation()

  const [speed, setSpeed] = useState('normal')
  const [viewMode, setViewMode] = useState('chart')
  const [result, setResult] = useState(null)
  const [scenarios, setScenarios] = useState([])
  const [selectedScenarioIds, setSelectedScenarioIds] = useState([])
  const [scenarioResults, setScenarioResults] = useState([])
  const [showDiff, setShowDiff] = useState(false)
  const [activeTab, setActiveTab] = useState('run')
  const [sensitivityResults, setSensitivityResults] = useState(null)
  const [sensitivityConfig, setSensitivityConfig] = useState(null)
  const [generatingReport, setGeneratingReport] = useState(false)
  const [runMeta, setRunMeta] = useState(null)

  const handleRun = useCallback(async () => {
    const config = {
      stopTime: model.experimentDefaults?.stopTime || 100,
      dt: model.experimentDefaults?.dt || 0.25,
      integrationMethod: model.experimentDefaults?.integrationMethod || 'rk4',
      seed: model.experimentDefaults?.seed || 42,
    }

    const batchSize = SPEED_SETTINGS[speed].batchSize

    try {
      let runResult
      if (batchSize === null) {
        runResult = await run(model, config)
      } else {
        runResult = await runAnimated(model, config, batchSize)
      }
      setResult(runResult)
      setScenarioResults([{ ...runResult, scenarioName: 'Base case' }])
      setRunMeta({
        runId: `run-${Date.now()}`,
        runLabel: `${model.name} — ${new Date().toLocaleDateString()}`,
        engineVersion: '0.1.0',
        seed: config.seed,
        prnAlgorithm: 'mulberry32',
        runTimestamp: new Date().toISOString(),
      })
      onRunComplete?.(runResult)
    } catch (error) {
      console.error('Run failed:', error)
    }
  }, [model, speed, run, runAnimated, onRunComplete])

  const handleExportReport = useCallback(async () => {
    alert('Report generation will be available in a future update.')
  }, [])

  const handleCreateScenario = useCallback((scenario) => {
    setScenarios(prev => [...prev, scenario])
  }, [])

  const handleUpdateScenario = useCallback((scenarioId, updated) => {
    setScenarios(prev => prev.map(s => s.id === scenarioId ? updated : s))
  }, [])

  const handleDeleteScenario = useCallback((scenarioId) => {
    setScenarios(prev => prev.filter(s => s.id !== scenarioId))
    setSelectedScenarioIds(prev => prev.filter(id => id !== scenarioId))
  }, [])

  const handleToggleScenario = useCallback((scenarioId) => {
    setSelectedScenarioIds(prev =>
      prev.includes(scenarioId)
        ? prev.filter(id => id !== scenarioId)
        : [...prev, scenarioId]
    )
  }, [])

  const handleRunScenarios = useCallback(async (scenarioIds) => {
    const config = {
      stopTime: model.experimentDefaults?.stopTime || 100,
      dt: model.experimentDefaults?.dt || 0.25,
      integrationMethod: model.experimentDefaults?.integrationMethod || 'rk4',
      seed: model.experimentDefaults?.seed || 42,
    }

    const selectedScenarios = scenarios.filter(s => scenarioIds.includes(s.id))

    const runPromises = selectedScenarios.map(async (scenario) => {
      const modifiedModel = {
        ...model,
        constants: (model.constants || []).map(c => ({
          ...c,
          value: scenario.overrides?.[c.id] !== undefined
            ? scenario.overrides[c.id]
            : c.value,
        })),
      }

      try {
        const result = await run(modifiedModel, config)
        return { ...result, scenarioName: scenario.name, scenarioId: scenario.id }
      } catch (error) {
        console.error(`Scenario ${scenario.name} failed:`, error)
        return null
      }
    })

    const results = await Promise.all(runPromises)
    const validResults = results.filter(r => r !== null)
    setScenarioResults(validResults)
    setResult(validResults.find(r => r.scenarioName === 'Base case') || validResults[0])
  }, [model, scenarios, run])

  const handleRunSensitivity = useCallback(async (config) => {
    setSensitivityConfig(config)
    const runConfig = {
      stopTime: model.experimentDefaults?.stopTime || 100,
      dt: model.experimentDefaults?.dt || 0.25,
      integrationMethod: model.experimentDefaults?.integrationMethod || 'rk4',
      seed: model.experimentDefaults?.seed || 42,
    }

    const stepSize = (config.max - config.min) / (config.steps - 1)
    const values = Array.from({ length: config.steps }, (_, i) => config.min + i * stepSize)

    const runPromises = values.map(async (value) => {
      const modifiedModel = {
        ...model,
        constants: (model.constants || []).map(c => ({
          ...c,
          value: c.id === config.parameterId ? value : c.value,
        })),
      }

      try {
        const result = await run(modifiedModel, runConfig)
        return result
      } catch (error) {
        console.error('Sensitivity run failed:', error)
        return null
      }
    })

    const results = await Promise.all(runPromises)
    const validResults = results.filter(r => r !== null)
    setSensitivityResults(validResults)
  }, [model, run])

  const handlePause = useCallback(() => pause(), [pause])
  const handleResume = useCallback(() => resume(), [resume])
  const handleStep = useCallback(() => step(), [step])
  const handleReset = useCallback(() => {
    reset()
    setResult(null)
  }, [reset])

  const progressPercent = progress.totalSteps > 0
    ? (progress.stepsDone / progress.totalSteps) * 100
    : 0

  return (
    <div style={{ display: 'flex', height: '100%' }}>
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <div style={{
          padding: spacing.md,
          borderBottom: `1px solid ${colors.gray200}`,
          backgroundColor: colors.white,
        }}>
          <div style={{ display: 'flex', gap: spacing.sm, marginBottom: spacing.md }}>
            <button
              onClick={() => setActiveTab('run')}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                fontWeight: activeTab === 'run' ? typography.fontWeightSemibold : typography.fontWeightNormal,
                backgroundColor: activeTab === 'run' ? colors.blue600 : colors.gray200,
                color: activeTab === 'run' ? colors.white : colors.gray700,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              Run
            </button>
            <button
              onClick={() => setActiveTab('sensitivity')}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                fontWeight: activeTab === 'sensitivity' ? typography.fontWeightSemibold : typography.fontWeightNormal,
                backgroundColor: activeTab === 'sensitivity' ? colors.blue600 : colors.gray200,
                color: activeTab === 'sensitivity' ? colors.white : colors.gray700,
                border: 'none',
                borderRadius: radii.sm,
                cursor: 'pointer',
              }}
            >
              Sensitivity
            </button>
          </div>

          {activeTab === 'run' && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.md }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                  <span style={{ fontSize: typography.fontSizeSm, fontWeight: typography.fontWeightMedium }}>
                    Speed:
                  </span>
                  {Object.entries(SPEED_SETTINGS).map(([key, setting]) => (
                    <button
                      key={key}
                      onClick={() => setSpeed(key)}
                      disabled={isRunning}
                      style={{
                        padding: `${spacing.xs} ${spacing.sm}`,
                        fontSize: typography.fontSizeXs,
                        backgroundColor: speed === key ? colors.blue600 : colors.gray200,
                        color: speed === key ? colors.white : colors.gray700,
                        border: 'none',
                        borderRadius: radii.sm,
                        cursor: isRunning ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {setting.label}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: spacing.sm }}>
                  <button
                    onClick={handleRun}
                    disabled={isRunning}
                    style={{
                      padding: `${spacing.sm} ${spacing.md}`,
                      fontSize: typography.fontSizeSm,
                      backgroundColor: isRunning ? colors.gray300 : colors.green600,
                      color: colors.white,
                      border: 'none',
                      borderRadius: radii.md,
                      cursor: isRunning ? 'not-allowed' : 'pointer',
                      fontWeight: typography.fontWeightSemibold,
                    }}
                  >
                    ▶ Run
                  </button>

                  {isRunning && (
                    <>
                      <button
                        onClick={isPaused ? handleResume : handlePause}
                        style={{
                          padding: `${spacing.sm} ${spacing.md}`,
                          fontSize: typography.fontSizeSm,
                          backgroundColor: colors.blue600,
                          color: colors.white,
                          border: 'none',
                          borderRadius: radii.md,
                          cursor: 'pointer',
                        }}
                      >
                        {isPaused ? '▶ Resume' : '⏸ Pause'}
                      </button>
                      <button
                        onClick={handleStep}
                        disabled={!isPaused}
                        style={{
                          padding: `${spacing.sm} ${spacing.md}`,
                          fontSize: typography.fontSizeSm,
                          backgroundColor: isPaused ? colors.amber600 : colors.gray300,
                          color: colors.white,
                          border: 'none',
                          borderRadius: radii.md,
                          cursor: isPaused ? 'pointer' : 'not-allowed',
                        }}
                      >
                        ⏭ Step
                      </button>
                      <button
                        onClick={handleReset}
                        style={{
                          padding: `${spacing.sm} ${spacing.md}`,
                          fontSize: typography.fontSizeSm,
                          backgroundColor: colors.red500,
                          color: colors.white,
                          border: 'none',
                          borderRadius: radii.md,
                          cursor: 'pointer',
                        }}
                      >
                        ⏹ Reset
                      </button>
                    </>
                  )}
                </div>

                <div style={{ flex: 1 }} />

                <button
                  onClick={() => setViewMode(viewMode === 'chart' ? 'live' : 'chart')}
                  style={{
                    padding: `${spacing.sm} ${spacing.md}`,
                    fontSize: typography.fontSizeSm,
                    backgroundColor: colors.gray200,
                    color: colors.gray700,
                    border: 'none',
                    borderRadius: radii.sm,
                    cursor: 'pointer',
                  }}
                >
                  {viewMode === 'chart' ? '📺 Live View' : '📊 Chart'}
                </button>

                <button
                  onClick={handleExportReport}
                  disabled={!result || generatingReport}
                  style={{
                    padding: `${spacing.sm} ${spacing.md}`,
                    fontSize: typography.fontSizeSm,
                    backgroundColor: !result || generatingReport ? colors.gray300 : colors.blue600,
                    color: colors.white,
                    border: 'none',
                    borderRadius: radii.md,
                    cursor: !result || generatingReport ? 'not-allowed' : 'pointer',
                    fontWeight: typography.fontWeightSemibold,
                  }}
                >
                  {generatingReport ? 'Generating...' : '📄 Export Report'}
                </button>
              </div>

              {(isRunning || result) && (
                <div>
                  <div style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: typography.fontSizeXs,
                    color: colors.gray600,
                    marginBottom: '4px',
                  }}>
                    <span>t = {currentTime.toFixed(2)} / {(model.experimentDefaults?.stopTime || 100).toFixed(2)}</span>
                    <span>{progressPercent.toFixed(1)}%</span>
                  </div>
                  <div style={{
                    height: '8px',
                    backgroundColor: colors.gray200,
                    borderRadius: radii.sm,
                    overflow: 'hidden',
                  }}>
                    <div style={{
                      width: `${progressPercent}%`,
                      height: '100%',
                      backgroundColor: colors.blue600,
                      transition: 'width 0.1s',
                    }} />
                  </div>
                </div>
              )}
            </>
          )}

          {activeTab === 'sensitivity' && (
            <SensitivityPanel
              model={model}
              onRunSensitivity={handleRunSensitivity}
              isRunning={isRunning}
            />
          )}
        </div>

        <div style={{ flex: 1, overflow: 'hidden' }}>
          {activeTab === 'sensitivity' && sensitivityResults ? (
            <EnvelopeChart
              results={sensitivityResults}
              outputVariable={sensitivityConfig?.outputVariable}
              parameterName={model.constants?.find(c => c.id === sensitivityConfig?.parameterId)?.name || ''}
              config={sensitivityConfig}
            />
          ) : viewMode === 'live' && partialResult ? (
            <LiveCanvasOverlay
              model={model}
              currentTime={currentTime}
              partialResult={partialResult}
            />
          ) : scenarioResults.length > 1 ? (
            <div>
              <div style={{
                padding: spacing.sm,
                borderBottom: `1px solid ${colors.gray200}`,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: spacing.xs, fontSize: typography.fontSizeSm }}>
                  <input
                    type="checkbox"
                    checked={showDiff}
                    onChange={(e) => setShowDiff(e.target.checked)}
                  />
                  Diff view (vs Base case)
                </label>
              </div>
              <ComparisonChart results={scenarioResults} showDiff={showDiff} />
            </div>
          ) : result?.timeSeries ? (
            <div style={{ padding: spacing.lg }}>
              <div style={{ fontSize: typography.fontSizeSm, color: colors.gray600 }}>
                Chart view — {result.timeSeries.length} ticks rendered
              </div>
            </div>
          ) : (
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              color: colors.gray400,
              fontSize: typography.fontSizeSm,
            }}>
              Click Run to execute the model
            </div>
          )}
        </div>
      </div>

      {activeTab === 'run' && (
        <ScenarioPanel
          model={model}
          scenarios={scenarios}
          onCreateScenario={handleCreateScenario}
          onUpdateScenario={handleUpdateScenario}
          onDeleteScenario={handleDeleteScenario}
          onRunScenarios={handleRunScenarios}
          selectedScenarioIds={selectedScenarioIds}
          onToggleScenario={handleToggleScenario}
        />
      )}
    </div>
  )
}
