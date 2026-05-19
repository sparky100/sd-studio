import React, { useState, useCallback } from 'react'
import { spacing, typography, colors, radii } from '../shared/tokens.js'
import { callLLMWithRetry } from '../../llm/apiClient.js'
import {
  buildNarrativePrompt,
  buildLoopAnalysisPrompt,
  buildSensitivityPrompt,
  buildComparisonPrompt,
  buildResultsQueryPrompt,
  buildReportRecommendationsPrompt,
  parseReportRecommendations,
} from '../../llm/prompts.js'
import { detectLoops } from '../../engine/loops.js'

function TabButton({ active, onClick, children, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: `${spacing.sm} ${spacing.md}`,
        fontSize: typography.fontSizeSm,
        fontWeight: active ? typography.fontWeightSemibold : typography.fontWeightNormal,
        backgroundColor: active ? colors.blue600 : disabled ? colors.gray100 : colors.gray200,
        color: active ? colors.white : disabled ? colors.gray400 : colors.gray700,
        border: 'none',
        borderRadius: radii.sm,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {children}
    </button>
  )
}

export default function AIInsightsPanel({ model, result, sensitivityResults, allRunResults }) {
  const [activeTab, setActiveTab] = useState('narrative')
  const [content, setContent] = useState({})
  const [loading, setLoading] = useState({})
  const [errors, setErrors] = useState({})
  const [question, setQuestion] = useState('')
  const [askHistory, setAskHistory] = useState([])

  const loops = detectLoops(model)
  const hasLoops = loops.reinforcing.length > 0 || loops.balancing.length > 0
  const hasSensitivity = sensitivityResults !== null
  const hasComparison = allRunResults?.length >= 2

  const generateNarrative = useCallback(async () => {
    setLoading(prev => ({ ...prev, narrative: true }))
    setErrors(prev => ({ ...prev, narrative: null }))

    try {
      const promptData = buildNarrativePrompt(model, result, result)
      const text = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      setContent(prev => ({ ...prev, narrative: text }))
    } catch (err) {
      setErrors(prev => ({ ...prev, narrative: err.message }))
    } finally {
      setLoading(prev => ({ ...prev, narrative: false }))
    }
  }, [model, result])

  const generateLoopAnalysis = useCallback(async () => {
    setLoading(prev => ({ ...prev, loops: true }))
    setErrors(prev => ({ ...prev, loops: null }))

    try {
      const promptData = buildLoopAnalysisPrompt(model, result)
      const text = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      setContent(prev => ({ ...prev, loops: text }))
    } catch (err) {
      setErrors(prev => ({ ...prev, loops: err.message }))
    } finally {
      setLoading(prev => ({ ...prev, loops: false }))
    }
  }, [model, result])

  const generateSensitivity = useCallback(async () => {
    setLoading(prev => ({ ...prev, sensitivity: true }))
    setErrors(prev => ({ ...prev, sensitivity: null }))

    try {
      const promptData = buildSensitivityPrompt(model, result, sensitivityResults)
      const text = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      setContent(prev => ({ ...prev, sensitivity: text }))
    } catch (err) {
      setErrors(prev => ({ ...prev, sensitivity: err.message }))
    } finally {
      setLoading(prev => ({ ...prev, sensitivity: false }))
    }
  }, [model, result, sensitivityResults])

  const generateComparison = useCallback(async (runA, runB) => {
    setLoading(prev => ({ ...prev, compare: true }))
    setErrors(prev => ({ ...prev, compare: null }))

    try {
      const promptData = buildComparisonPrompt(model.name, runA, runB)
      const text = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      setContent(prev => ({ ...prev, compare: text }))
    } catch (err) {
      setErrors(prev => ({ ...prev, compare: err.message }))
    } finally {
      setLoading(prev => ({ ...prev, compare: false }))
    }
  }, [model.name])

  const askQuestion = useCallback(async () => {
    if (!question.trim()) return

    const userQ = question.trim()
    setAskHistory(prev => [...prev, { role: 'user', content: userQ }])
    setQuestion('')
    setLoading(prev => ({ ...prev, ask: true }))

    try {
      const promptData = buildResultsQueryPrompt(model, result, userQ)
      const text = await callLLMWithRetry(promptData.user, promptData.system, { maxTokens: promptData.maxTokens })
      setAskHistory(prev => [...prev, { role: 'assistant', content: text }])
    } catch (err) {
      setAskHistory(prev => [...prev, { role: 'assistant', content: `Error: ${err.message}` }])
    } finally {
      setLoading(prev => ({ ...prev, ask: false }))
    }
  }, [question, model, result])

  React.useEffect(() => {
    if (result?.narrative_text && !content.narrative) {
      setContent(prev => ({ ...prev, narrative: result.narrative_text }))
    }
  }, [result?.narrative_text])

  const tabs = [
    { id: 'narrative', label: 'Narrative', disabled: !result },
    { id: 'loops', label: 'Loops', disabled: !result || !hasLoops },
    { id: 'sensitivity', label: 'Sensitivity', disabled: !result || !hasSensitivity },
    { id: 'compare', label: 'Compare', disabled: !result || !hasComparison },
    { id: 'ask', label: 'Ask', disabled: !result },
  ]

  const renderContent = () => {
    if (activeTab === 'narrative') {
      if (content.narrative) {
        return (
          <div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: typography.fontSizeSm, lineHeight: 1.6 }}>
              {content.narrative}
            </div>
            <button
              onClick={generateNarrative}
              disabled={loading.narrative}
              style={{
                marginTop: spacing.md,
                padding: `${spacing.xs} ${spacing.sm}`,
                fontSize: typography.fontSizeXs,
                backgroundColor: colors.gray200,
                border: 'none',
                borderRadius: radii.sm,
                cursor: loading.narrative ? 'not-allowed' : 'pointer',
              }}
            >
              Regenerate
            </button>
          </div>
        )
      }
      if (errors.narrative) {
        return <div style={{ color: colors.red600, fontSize: typography.fontSizeSm }}>Analysis unavailable. Try again.</div>
      }
      return (
        <button
          onClick={generateNarrative}
          disabled={loading.narrative}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.blue600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: loading.narrative ? 'not-allowed' : 'pointer',
          }}
        >
          {loading.narrative ? 'Generating...' : 'Generate Narrative'}
        </button>
      )
    }

    if (activeTab === 'loops') {
      if (!hasLoops) {
        return <div style={{ color: colors.gray400, fontSize: typography.fontSizeSm }}>No feedback loops detected in this model.</div>
      }
      if (content.loops) {
        return (
          <div style={{ whiteSpace: 'pre-wrap', fontSize: typography.fontSizeSm, lineHeight: 1.6 }}>
            {content.loops}
          </div>
        )
      }
      if (errors.loops) {
        return <div style={{ color: colors.red600, fontSize: typography.fontSizeSm }}>Analysis unavailable. Try again.</div>
      }
      return (
        <button
          onClick={generateLoopAnalysis}
          disabled={loading.loops}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.blue600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: loading.loops ? 'not-allowed' : 'pointer',
          }}
        >
          {loading.loops ? 'Generating...' : 'Generate Loop Analysis'}
        </button>
      )
    }

    if (activeTab === 'sensitivity') {
      if (!hasSensitivity) {
        return <div style={{ color: colors.gray400, fontSize: typography.fontSizeSm }}>Run a sensitivity analysis first.</div>
      }
      if (content.sensitivity) {
        return (
          <div style={{ whiteSpace: 'pre-wrap', fontSize: typography.fontSizeSm, lineHeight: 1.6 }}>
            {content.sensitivity}
          </div>
        )
      }
      if (errors.sensitivity) {
        return <div style={{ color: colors.red600, fontSize: typography.fontSizeSm }}>Analysis unavailable. Try again.</div>
      }
      return (
        <button
          onClick={generateSensitivity}
          disabled={loading.sensitivity}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.blue600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: loading.sensitivity ? 'not-allowed' : 'pointer',
          }}
        >
          {loading.sensitivity ? 'Generating...' : 'Generate Sensitivity Analysis'}
        </button>
      )
    }

    if (activeTab === 'compare') {
      if (!hasComparison) {
        return <div style={{ color: colors.gray400, fontSize: typography.fontSizeSm }}>Run at least two scenarios to compare.</div>
      }
      if (content.compare) {
        return (
          <div style={{ whiteSpace: 'pre-wrap', fontSize: typography.fontSizeSm, lineHeight: 1.6 }}>
            {content.compare}
          </div>
        )
      }
      if (errors.compare) {
        return <div style={{ color: colors.red600, fontSize: typography.fontSizeSm }}>Analysis unavailable. Try again.</div>
      }
      return (
        <button
          onClick={() => generateComparison(allRunResults[0], allRunResults[1])}
          disabled={loading.compare}
          style={{
            padding: `${spacing.sm} ${spacing.md}`,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.blue600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: loading.compare ? 'not-allowed' : 'pointer',
          }}
        >
          {loading.compare ? 'Generating...' : 'Generate Comparison'}
        </button>
      )
    }

    if (activeTab === 'ask') {
      return (
        <div>
          <div style={{
            maxHeight: '300px',
            overflowY: 'auto',
            marginBottom: spacing.md,
            padding: spacing.sm,
            backgroundColor: colors.gray50,
            borderRadius: radii.sm,
          }}>
            {askHistory.length === 0 ? (
              <div style={{ color: colors.gray400, fontSize: typography.fontSizeSm }}>
                Ask a question about this run...
              </div>
            ) : (
              askHistory.map((msg, i) => (
                <div
                  key={i}
                  style={{
                    marginBottom: spacing.sm,
                    paddingBottom: spacing.sm,
                    borderBottom: i < askHistory.length - 1 ? `1px solid ${colors.gray200}` : 'none',
                  }}
                >
                  <div style={{
                    fontSize: typography.fontSizeXs,
                    fontWeight: typography.fontWeightSemibold,
                    color: msg.role === 'user' ? colors.blue600 : colors.gray600,
                    marginBottom: '4px',
                  }}>
                    {msg.role === 'user' ? 'You' : 'AI'}
                  </div>
                  <div style={{ fontSize: typography.fontSizeSm, whiteSpace: 'pre-wrap' }}>
                    {msg.content}
                  </div>
                </div>
              ))
            )}
            {loading.ask && (
              <div style={{ color: colors.gray400, fontSize: typography.fontSizeSm }}>
                Thinking...
              </div>
            )}
          </div>
          <div style={{ display: 'flex', gap: spacing.xs }}>
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && askQuestion()}
              placeholder="Ask a question about this run..."
              disabled={loading.ask}
              style={{
                flex: 1,
                padding: spacing.sm,
                fontSize: typography.fontSizeSm,
                border: `1px solid ${colors.gray300}`,
                borderRadius: radii.sm,
              }}
            />
            <button
              onClick={askQuestion}
              disabled={loading.ask || !question.trim()}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                backgroundColor: loading.ask || !question.trim() ? colors.gray300 : colors.blue600,
                color: colors.white,
                border: 'none',
                borderRadius: radii.md,
                cursor: loading.ask || !question.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              Ask
            </button>
          </div>
        </div>
      )
    }

    return null
  }

  return (
    <div style={{
      padding: spacing.lg,
      borderTop: `1px solid ${colors.gray200}`,
      backgroundColor: colors.white,
    }}>
      <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>AI Insights</h3>
      
      <div style={{ display: 'flex', gap: spacing.xs, marginBottom: spacing.md, flexWrap: 'wrap' }}>
        {tabs.map(tab => (
          <TabButton
            key={tab.id}
            active={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            disabled={tab.disabled}
          >
            {tab.label}
          </TabButton>
        ))}
      </div>

      <div style={{ minHeight: '200px' }}>
        {renderContent()}
      </div>
    </div>
  )
}
