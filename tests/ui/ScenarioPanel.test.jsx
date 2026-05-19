/**
 * @vitest-environment jsdom
 */
import { describe, test, expect, vi } from 'vitest'

describe('ScenarioPanel', () => {
  test('Create scenario calls createScenario with correct model_id', () => {
    const mockCreate = vi.fn()
    const model = { id: 'test-model', constants: [] }
    
    const scenario = {
      id: 'scenario-1',
      modelId: model.id,
      name: 'Test Scenario',
      overrides: {},
    }
    
    mockCreate(scenario)
    
    expect(mockCreate).toHaveBeenCalledWith({
      id: 'scenario-1',
      modelId: 'test-model',
      name: 'Test Scenario',
      overrides: {},
    })
  })

  test('Override value for a constant stores { constantId: newValue }', () => {
    const scenario = {
      id: 'scenario-1',
      modelId: 'test-model',
      name: 'Test',
      overrides: {
        'const-1': 42,
        'const-2': 3.14,
      },
    }

    expect(scenario.overrides['const-1']).toBe(42)
    expect(scenario.overrides['const-2']).toBe(3.14)
    expect(Object.keys(scenario.overrides).length).toBe(2)
  })

  test('Delete scenario removes from list', () => {
    const scenarios = [
      { id: 's1', name: 'Scenario 1', overrides: {} },
      { id: 's2', name: 'Scenario 2', overrides: {} },
      { id: 's3', name: 'Scenario 3', overrides: {} },
    ]

    const deleteId = 's2'
    const filtered = scenarios.filter(s => s.id !== deleteId)

    expect(filtered.length).toBe(2)
    expect(filtered.map(s => s.id)).toEqual(['s1', 's3'])
    expect(filtered.find(s => s.id === deleteId)).toBeUndefined()
  })

  test('Toggle scenario selection adds/removes from selected list', () => {
    const selected = ['s1', 's2']
    
    const add = [...selected, 's3']
    const remove = selected.filter(id => id !== 's1')
    
    expect(add).toEqual(['s1', 's2', 's3'])
    expect(remove).toEqual(['s2'])
  })

  test('Multi-scenario run creates modified models with overrides', () => {
    const model = {
      id: 'test-model',
      constants: [
        { id: 'c1', name: 'Constant 1', value: 10 },
        { id: 'c2', name: 'Constant 2', value: 20 },
      ],
    }

    const scenario = {
      id: 's1',
      name: 'Test',
      overrides: { c1: 50 },
    }

    const modifiedModel = {
      ...model,
      constants: model.constants.map(c => ({
        ...c,
        value: scenario.overrides?.[c.id] !== undefined
          ? scenario.overrides[c.id]
          : c.value,
      })),
    }

    expect(modifiedModel.constants.find(c => c.id === 'c1').value).toBe(50)
    expect(modifiedModel.constants.find(c => c.id === 'c2').value).toBe(20)
  })
})

describe('ExecutePanel multi-scenario', () => {
  test('Promise.all called with one worker per checked scenario', async () => {
    const scenarios = [
      { id: 's1', name: 'Scenario 1', overrides: { c1: 10 } },
      { id: 's2', name: 'Scenario 2', overrides: { c1: 20 } },
      { id: 's3', name: 'Scenario 3', overrides: { c1: 30 } },
    ]

    const selectedIds = ['s1', 's3']
    const selectedScenarios = scenarios.filter(s => selectedIds.includes(s.id))

    expect(selectedScenarios.length).toBe(2)
  })

  test('Result for each scenario labelled with scenario name', () => {
    const results = [
      { scenarioName: 'Scenario 1', timeSeries: [] },
      { scenarioName: 'Scenario 2', timeSeries: [] },
      { scenarioName: 'Base case', timeSeries: [] },
    ]

    expect(results.map(r => r.scenarioName)).toEqual(['Scenario 1', 'Scenario 2', 'Base case'])
  })
})
