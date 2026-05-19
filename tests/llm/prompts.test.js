/**
 * @vitest-environment jsdom
 */
import { describe, test, expect } from 'vitest'
import {
  buildModelDescriptionPrompt,
  buildNarrativePrompt,
  buildReportRecommendationsPrompt,
  parseReportRecommendations,
  buildAIDesignerPrompt,
} from '../../src/llm/prompts.js'

describe('buildModelDescriptionPrompt', () => {
  test('output is non-empty string', () => {
    const model = {
      name: 'Test Model',
      description: 'A test model',
      stocks: [{ id: 's1', name: 'Population', units: 'people' }],
      flows: [{ id: 'f1', name: 'Births' }],
      constants: [{ id: 'c1', name: 'BirthRate', value: 0.02 }],
    }

    const result = buildModelDescriptionPrompt(model)
    expect(result.system).toBeTruthy()
    expect(result.user).toBeTruthy()
    expect(result.maxTokens).toBe(400)
  })

  test('system prompt instructs LLM to avoid jargon', () => {
    const model = {
      name: 'Test Model',
      description: 'A test model',
      stocks: [{ id: 's1', name: 'Population', units: 'people' }],
      flows: [{ id: 'f1', name: 'Births' }],
    }

    const result = buildModelDescriptionPrompt(model)
    expect(result.system).toContain('Do not use the words')
    expect(result.system).toContain('stock')
    expect(result.system).toContain('flow')
  })
})

describe('buildNarrativePrompt', () => {
  test('output mentions model name and at least one variable name', () => {
    const model = {
      name: 'Predator-Prey Model',
      description: 'Lotka-Volterra dynamics',
      stocks: [
        { id: 'prey', name: 'Prey', units: 'animals' },
        { id: 'predator', name: 'Predator', units: 'animals' },
      ],
      flows: [],
    }

    const results = {
      timeSeries: [
        { time: 0, stocks: [{ name: 'Prey', value: 100 }, { name: 'Predator', value: 10 }] },
        { time: 1, stocks: [{ name: 'Prey', value: 110 }, { name: 'Predator', value: 12 }] },
      ],
    }

    const result = buildNarrativePrompt(model, {}, results)
    expect(result.user).toContain('Predator-Prey Model')
    expect(result.user).toMatch(/Prey|Predator/)
  })
})

describe('buildReportRecommendationsPrompt', () => {
  test('output contains json in system prompt', () => {
    const model = {
      name: 'Business Growth',
      stocks: [{ id: 'customers', name: 'Customers', units: 'people' }],
      flows: [],
    }

    const results = {
      timeSeries: [
        { time: 0, stocks: [{ name: 'Customers', value: 100 }] },
        { time: 10, stocks: [{ name: 'Customers', value: 500 }] },
      ],
    }

    const result = buildReportRecommendationsPrompt(model, results)
    expect(result.system.toLowerCase()).toContain('json')
    expect(result.maxTokens).toBe(700)
  })
})

describe('parseReportRecommendations', () => {
  test('valid JSON array returns array', () => {
    const text = JSON.stringify([
      { priority: 1, headline: 'Test', finding: 'Found', action: 'Do', expectedImpact: 'Good', confidence: 'HIGH' },
    ])

    const result = parseReportRecommendations(text)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(1)
    expect(result[0].headline).toBe('Test')
  })

  test('malformed JSON returns empty array', () => {
    const text = 'not valid json at all'
    const result = parseReportRecommendations(text)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(0)
  })

  test('with markdown fences returns array', () => {
    const text = '```json\n' + JSON.stringify([
      { priority: 1, headline: 'Test', finding: 'Found', action: 'Do', expectedImpact: 'Good', confidence: 'MEDIUM' },
    ]) + '\n```'

    const result = parseReportRecommendations(text)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(1)
    expect(result[0].headline).toBe('Test')
  })

  test('with plain markdown fences (no json tag) returns array', () => {
    const text = '```\n' + JSON.stringify([
      { priority: 2, headline: 'Another', finding: 'Found', action: 'Do', expectedImpact: 'Good', confidence: 'LOW' },
    ]) + '\n```'

    const result = parseReportRecommendations(text)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(1)
  })

  test('null input returns empty array', () => {
    expect(parseReportRecommendations(null)).toEqual([])
    expect(parseReportRecommendations(undefined)).toEqual([])
    expect(parseReportRecommendations('')).toEqual([])
  })

  test('JSON object (not array) returns empty array', () => {
    const text = JSON.stringify({ error: 'something went wrong' })
    const result = parseReportRecommendations(text)
    expect(Array.isArray(result)).toBe(true)
    expect(result.length).toBe(0)
  })
})

describe('buildAIDesignerPrompt', () => {
  test('includes schema contract in system prompt', () => {
    const result = buildAIDesignerPrompt('Create a model', null, [])
    expect(result.system).toContain('Required schema')
    expect(result.system).toContain('stocks')
    expect(result.system).toContain('flows')
    expect(result.maxTokens).toBe(2000)
  })

  test('includes user message in user prompt', () => {
    const result = buildAIDesignerPrompt('Model an SIR epidemic', null, [])
    expect(result.user).toContain('SIR epidemic')
  })

  test('includes conversation history when provided', () => {
    const history = [
      { role: 'user', content: 'First message' },
      { role: 'assistant', content: 'Response' },
    ]
    const result = buildAIDesignerPrompt('Second message', null, history)
    expect(result.user).toContain('First message')
    expect(result.user).toContain('Response')
    expect(result.user).toContain('Second message')
  })
})
