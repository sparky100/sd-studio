import { describe, test, expect } from 'vitest'
import { detectLoops } from '../../src/engine/loops.js'

describe('detectLoops', () => {
  test('simple two-node cycle with one positive link → Reinforcing', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'c2', fromId: 'a1', toId: 's1', polarity: '+' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(1)
    expect(result.balancing.length).toBe(0)
    expect(result.reinforcing[0].label).toBe('R1')
    expect(result.reinforcing[0].type).toBe('R')
  })

  test('simple two-node cycle with one negative link → Balancing', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'c2', fromId: 'a1', toId: 's1', polarity: '-' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(0)
    expect(result.balancing.length).toBe(1)
    expect(result.balancing[0].label).toBe('B1')
    expect(result.balancing[0].type).toBe('B')
  })

  test('three-node cycle, two negatives → Reinforcing', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'c2', fromId: 'a1', toId: 'a2', polarity: '-' },
        { id: 'c3', fromId: 'a2', toId: 's1', polarity: '-' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(1)
    expect(result.balancing.length).toBe(0)
    expect(result.reinforcing[0].label).toBe('R1')
  })

  test('three-node cycle, one negative → Balancing', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'c2', fromId: 'a1', toId: 'a2', polarity: '+' },
        { id: 'c3', fromId: 'a2', toId: 's1', polarity: '-' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(0)
    expect(result.balancing.length).toBe(1)
    expect(result.balancing[0].label).toBe('B1')
  })

  test('no cycles → both arrays empty', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(0)
    expect(result.balancing.length).toBe(0)
  })

  test('two independent cycles → two entries in correct arrays', () => {
    const model = {
      stocks: [{ id: 's1', name: 'S1' }, { id: 's2', name: 'S2' }],
      flows: [],
      auxiliaries: [{ id: 'a1', name: 'A1' }, { id: 'a2', name: 'A2' }],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 's1', toId: 'a1', polarity: '+' },
        { id: 'c2', fromId: 'a1', toId: 's1', polarity: '+' },
        { id: 'c3', fromId: 's2', toId: 'a2', polarity: '+' },
        { id: 'c4', fromId: 'a2', toId: 's2', polarity: '-' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(1)
    expect(result.balancing.length).toBe(1)
  })

  test('exponential growth: stock → flow → stock with causal link → R', () => {
    const model = {
      stocks: [
        { id: 'population', name: 'Population' },
      ],
      flows: [
        { id: 'births', name: 'Births', sourceStockId: null, destStockId: 'population' },
      ],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 'population', toId: 'births', polarity: '+' },
      ],
    }

    const result = detectLoops(model)
    expect(result.reinforcing.length).toBe(1)
    expect(result.balancing.length).toBe(0)
    expect(result.reinforcing[0].label).toBe('R1')
  })

  test('balancing loop: stock → aux → flow → stock with one negative → B', () => {
    const model = {
      stocks: [
        { id: 'population', name: 'Population' },
      ],
      flows: [
        { id: 'deaths', name: 'Deaths', sourceStockId: 'population', destStockId: null },
      ],
      auxiliaries: [
        { id: 'deathRate', name: 'Death Rate' },
      ],
      constants: [],
      tableFunctions: [],
      causalLinks: [
        { id: 'c1', fromId: 'population', toId: 'deathRate', polarity: '+' },
        { id: 'c2', fromId: 'deathRate', toId: 'deaths', polarity: '+' },
      ],
    }

    const result = detectLoops(model)
    expect(result.balancing.length).toBeGreaterThanOrEqual(1)
    expect(result.reinforcing.length).toBe(0)
  })
})
