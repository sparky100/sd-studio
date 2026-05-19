import React, { useState, useCallback, useRef } from 'react'
import { spacing, typography, colors, radii } from '../shared/tokens.js'
import { callLLMWithRetry } from '../../llm/apiClient.js'
import { buildAIDesignerPrompt } from '../../llm/prompts.js'

function ChatMessage({ role, content, isLoading }) {
  const isUser = role === 'user'
  
  return (
    <div style={{
      padding: spacing.md,
      backgroundColor: isUser ? colors.blue500 + '15' : colors.gray50,
      borderRadius: radii.md,
      marginBottom: spacing.sm,
    }}>
      <div style={{
        fontSize: typography.fontSizeXs,
        fontWeight: typography.fontWeightSemibold,
        color: isUser ? colors.blue600 : colors.gray600,
        marginBottom: spacing.xs,
      }}>
        {isUser ? 'You' : 'AI Designer'}
      </div>
      {isLoading ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: spacing.xs }}>
          <div style={{
            width: '16px',
            height: '16px',
            border: `2px solid ${colors.gray300}`,
            borderTopColor: colors.blue600,
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
          }} />
          <span style={{ fontSize: typography.fontSizeSm, color: colors.gray500 }}>
            Generating model...
          </span>
        </div>
      ) : (
        <div style={{ fontSize: typography.fontSizeSm, color: colors.gray700, whiteSpace: 'pre-wrap' }}>
          {content}
        </div>
      )}
    </div>
  )
}

function DiffPreview({ candidate, current, onAccept, onReject, onEditInForms }) {
  const renderSection = (title, items, getKey, renderRow) => (
    <div style={{ marginBottom: spacing.md }}>
      <h4 style={{ margin: `0 0 ${spacing.xs} 0`, fontSize: typography.fontSizeSm, color: colors.gray600 }}>
        {title}
      </h4>
      <table style={{ width: '100%', fontSize: typography.fontSizeXs, borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ borderBottom: `1px solid ${colors.gray200}` }}>
            <th style={{ textAlign: 'left', padding: spacing.xs }}>Name</th>
            <th style={{ textAlign: 'left', padding: spacing.xs }}>Units</th>
            <th style={{ textAlign: 'left', padding: spacing.xs }}>Equation/Value</th>
          </tr>
        </thead>
        <tbody>
          {items.map(item => (
            <tr
              key={getKey(item)}
              style={{
                borderBottom: `1px solid ${colors.gray100}`,
                backgroundColor: colors.green500 + '15',
              }}
            >
              {renderRow(item)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div style={{
      padding: spacing.md,
      overflowY: 'auto',
      height: '100%',
    }}>
      <h3 style={{ margin: `0 0 ${spacing.md} 0`, fontSize: typography.fontSizeMd }}>
        Preview Generated Model
      </h3>
      
      {renderSection(
        'Stocks',
        candidate.stocks || [],
        item => item.id,
        item => (
          <>
            <td style={{ padding: spacing.xs }}>{item.name}</td>
            <td style={{ padding: spacing.xs }}>{item.units || '—'}</td>
            <td style={{ padding: spacing.xs }}>{item.initialEquation || '—'}</td>
          </>
        )
      )}

      {renderSection(
        'Flows',
        candidate.flows || [],
        item => item.id,
        item => (
          <>
            <td style={{ padding: spacing.xs }}>{item.name}</td>
            <td style={{ padding: spacing.xs }}>{item.units || '—'}</td>
            <td style={{ padding: spacing.xs }}>{item.equation || '—'}</td>
          </>
        )
      )}

      {renderSection(
        'Auxiliaries',
        candidate.auxiliaries || [],
        item => item.id,
        item => (
          <>
            <td style={{ padding: spacing.xs }}>{item.name}</td>
            <td style={{ padding: spacing.xs }}>{item.units || '—'}</td>
            <td style={{ padding: spacing.xs }}>{item.equation || '—'}</td>
          </>
        )
      )}

      {renderSection(
        'Constants',
        candidate.constants || [],
        item => item.id,
        item => (
          <>
            <td style={{ padding: spacing.xs }}>{item.name}</td>
            <td style={{ padding: spacing.xs }}>{item.units || '—'}</td>
            <td style={{ padding: spacing.xs }}>{item.value ?? '—'}</td>
          </>
        )
      )}

      <div style={{
        display: 'flex',
        gap: spacing.sm,
        marginTop: spacing.md,
        paddingTop: spacing.md,
        borderTop: `1px solid ${colors.gray200}`,
      }}>
        <button
          onClick={onAccept}
          style={{
            flex: 1,
            padding: spacing.sm,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.green600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: 'pointer',
            fontWeight: typography.fontWeightSemibold,
          }}
        >
          ✓ Accept
        </button>
        <button
          onClick={onEditInForms}
          style={{
            flex: 1,
            padding: spacing.sm,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.blue600,
            color: colors.white,
            border: 'none',
            borderRadius: radii.md,
            cursor: 'pointer',
          }}
        >
          ✎ Edit in Forms
        </button>
        <button
          onClick={onReject}
          style={{
            flex: 1,
            padding: spacing.sm,
            fontSize: typography.fontSizeSm,
            backgroundColor: colors.gray200,
            color: colors.gray700,
            border: 'none',
            borderRadius: radii.md,
            cursor: 'pointer',
          }}
        >
          ✗ Reject
        </button>
      </div>
    </div>
  )
}

export default function AIDesigner({ model, onChange, userId }) {
  const [messages, setMessages] = useState([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [candidateModel, setCandidateModel] = useState(null)
  const [error, setError] = useState(null)
  const messagesEndRef = useRef(null)

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  React.useEffect(() => {
    scrollToBottom()
  }, [messages])

  const handleSubmit = useCallback(async () => {
    if (!input.trim() || loading) return

    const userMessage = { role: 'user', content: input.trim() }
    const newMessages = [...messages, userMessage]
    setMessages(newMessages)
    setInput('')
    setLoading(true)
    setError(null)
    setCandidateModel(null)

    try {
      const promptData = buildAIDesignerPrompt(userMessage.content, model, messages)
      
      const response = await callLLMWithRetry(
        promptData.user,
        promptData.system,
        { maxTokens: promptData.maxTokens }
      )

      let parsed
      try {
        parsed = JSON.parse(response)
      } catch (e) {
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: 'I could not generate a valid model. Please try rephrasing your description.',
        }])
        setLoading(false)
        return
      }

      if (parsed.error) {
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: parsed.error,
        }])
        setLoading(false)
        return
      }

      setCandidateModel(parsed)
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `I've generated a model based on your description. Please review the preview on the right.`,
      }])
    } catch (err) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        content: `Error: ${err.message}`,
      }])
    } finally {
      setLoading(false)
    }
  }, [input, loading, messages, model])

  const handleAccept = useCallback(() => {
    if (candidateModel) {
      onChange(candidateModel)
      setCandidateModel(null)
      setMessages([])
    }
  }, [candidateModel, onChange])

  const handleReject = useCallback(() => {
    setCandidateModel(null)
  }, [])

  const handleEditInForms = useCallback(() => {
    if (candidateModel) {
      onChange(candidateModel)
      setCandidateModel(null)
    }
  }, [candidateModel, onChange])

  return (
    <div style={{ display: 'flex', height: '100%' }}>
      <div style={{
        flex: '0 0 55%',
        display: 'flex',
        flexDirection: 'column',
        borderRight: `1px solid ${colors.gray200}`,
      }}>
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: spacing.md,
        }}>
          {messages.length === 0 ? (
            <div style={{
              textAlign: 'center',
              color: colors.gray400,
              fontSize: typography.fontSizeSm,
              padding: spacing.xxl,
            }}>
              Describe the system you want to model.<br />
              Example: "Model a simple SIR epidemic with infection and recovery"
            </div>
          ) : (
            messages.map((msg, i) => (
              <ChatMessage
                key={i}
                role={msg.role}
                content={msg.content}
                isLoading={msg.isLoading}
              />
            ))
          )}
          {loading && (
            <ChatMessage role="assistant" content="" isLoading={true} />
          )}
          <div ref={messagesEndRef} />
        </div>

        <div style={{
          padding: spacing.md,
          borderTop: `1px solid ${colors.gray200}`,
        }}>
          <div style={{ display: 'flex', gap: spacing.xs }}>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSubmit()}
              placeholder="Describe the system to model..."
              disabled={loading}
              style={{
                flex: 1,
                padding: spacing.sm,
                fontSize: typography.fontSizeSm,
                border: `1px solid ${colors.gray300}`,
                borderRadius: radii.sm,
              }}
            />
            <button
              onClick={handleSubmit}
              disabled={loading || !input.trim()}
              style={{
                padding: `${spacing.sm} ${spacing.md}`,
                fontSize: typography.fontSizeSm,
                backgroundColor: loading || !input.trim() ? colors.gray300 : colors.blue600,
                color: colors.white,
                border: 'none',
                borderRadius: radii.md,
                cursor: loading || !input.trim() ? 'not-allowed' : 'pointer',
              }}
            >
              Send
            </button>
          </div>
        </div>
      </div>

      <div style={{
        flex: '0 0 45%',
        backgroundColor: colors.white,
        overflow: 'hidden',
      }}>
        {candidateModel ? (
          <DiffPreview
            candidate={candidateModel}
            current={model}
            onAccept={handleAccept}
            onReject={handleReject}
            onEditInForms={handleEditInForms}
          />
        ) : (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            height: '100%',
            color: colors.gray400,
            fontSize: typography.fontSizeSm,
          }}>
            Model preview will appear here
          </div>
        )}
      </div>
    </div>
  )
}
