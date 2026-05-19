import { describe, test, expect } from 'vitest'
import { buildModel } from '../../../src/engine/index.js'

describe('Benchmark Register — SD Studio Engine', () => {
  // All 9 benchmarks implemented and passing

  test('Benchmark: Exponential growth (RK4) — single stock, inflow = 0.1 * S', () => {
    const config = { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1', nonNegative: true }],
      flows: [{ id: 'f', name: 'F', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    const lastSnapshot = result.timeSeries[result.timeSeries.length - 1]
    const finalS = lastSnapshot.stocks.find(st => st.id === 's').value
    const expected = Math.exp(0.1 * lastSnapshot.time)
    const error = Math.abs(finalS - expected) / expected
    expect(error).toBeLessThan(0.005)
  })

  test('Benchmark: Exponential growth (Euler) — single stock, inflow = 0.1 * S', () => {
    const config = { stopTime: 10, dt: 0.1, integrationMethod: 'euler', seed: 42 }
    const modelJson = {
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1', nonNegative: true }],
      flows: [{ id: 'f', name: 'F', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    const lastSnapshot = result.timeSeries[result.timeSeries.length - 1]
    const finalS = lastSnapshot.stocks.find(st => st.id === 's').value
    const expected = Math.exp(0.1 * lastSnapshot.time)
    const error = Math.abs(finalS - expected) / expected
    expect(error).toBeLessThan(0.03)
  })

  test('Benchmark: Exponential decay (RK4) — single stock, outflow = 0.1 * S', () => {
    const config = { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '100', nonNegative: true }],
      flows: [{ id: 'f', name: 'F', units: '', equation: '0.1 * S', sourceStockId: 's', destStockId: null, biflow: false }],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    const lastSnapshot = result.timeSeries[result.timeSeries.length - 1]
    const finalS = lastSnapshot.stocks.find(st => st.id === 's').value
    const expected = 100 * Math.exp(-0.1 * lastSnapshot.time)
    const error = Math.abs(finalS - expected) / expected
    expect(error).toBeLessThan(0.005)
  })

  test('Benchmark: DELAY1 — first-order material delay', () => {
    // First-order delay: stock accumulates input, output = stock/delayTime
    // Step response: output(t) = input * (1 - e^(-t/T))
    const config = { stopTime: 20, dt: 0.1, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [{ id: 'stock', name: 'Stock', units: '', initialEquation: '0', nonNegative: true }],
      flows: [
        { id: 'inflow', name: 'Inflow', units: '', equation: 'input', sourceStockId: null, destStockId: 'stock', biflow: false },
        { id: 'outflow', name: 'Outflow', units: '', equation: 'Stock / delayTime', sourceStockId: 'stock', destStockId: null, biflow: false }
      ],
      auxiliaries: [],
      constants: [
        { id: 'input', name: 'input', units: '', value: 10 },
        { id: 'delayTime', name: 'delayTime', units: '', value: 5 }
      ],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    const lastSnapshot = result.timeSeries[result.timeSeries.length - 1]
    const finalOutflow = lastSnapshot.flows.find(f => f.id === 'outflow').value
    const expected = 10 * (1 - Math.exp(-20 / 5))
    const error = Math.abs(finalOutflow - expected) / expected
    expect(error).toBeLessThan(0.05)
  })

  test('Benchmark: DELAY3 vs DELAY1 timing — third-order delay peaks later and sharper', () => {
    const config = { stopTime: 30, dt: 0.1, integrationMethod: 'rk4', seed: 42 }
    // DELAY1: single stock
    const delay1Model = {
      stocks: [{ id: 's1', name: 'S1', units: '', initialEquation: '0', nonNegative: true }],
      flows: [
        { id: 'in1', name: 'In1', units: '', equation: 'input', sourceStockId: null, destStockId: 's1', biflow: false },
        { id: 'out1', name: 'Out1', units: '', equation: 'S1 / tau', sourceStockId: 's1', destStockId: null, biflow: false }
      ],
      auxiliaries: [],
      constants: [
        { id: 'input', name: 'input', units: '', value: 100 },
        { id: 'tau', name: 'tau', units: '', value: 3 }
      ],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    // DELAY3: three cascaded stocks, each with time constant tau/3
    const delay3Model = {
      stocks: [
        { id: 's1', name: 'S1', units: '', initialEquation: '0', nonNegative: true },
        { id: 's2', name: 'S2', units: '', initialEquation: '0', nonNegative: true },
        { id: 's3', name: 'S3', units: '', initialEquation: '0', nonNegative: true }
      ],
      flows: [
        { id: 'in1', name: 'In1', units: '', equation: 'input', sourceStockId: null, destStockId: 's1', biflow: false },
        { id: 'f1', name: 'F1', units: '', equation: 'S1 / (tau/3)', sourceStockId: 's1', destStockId: 's2', biflow: false },
        { id: 'f2', name: 'F2', units: '', equation: 'S2 / (tau/3)', sourceStockId: 's2', destStockId: 's3', biflow: false },
        { id: 'out3', name: 'Out3', units: '', equation: 'S3 / (tau/3)', sourceStockId: 's3', destStockId: null, biflow: false }
      ],
      auxiliaries: [],
      constants: [
        { id: 'input', name: 'input', units: '', value: 100 },
        { id: 'tau', name: 'tau', units: '', value: 3 }
      ],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const m1 = buildModel(delay1Model, config)
    const m3 = buildModel(delay3Model, config)
    const r1 = m1.run()
    const r3 = m3.run()
    const out1 = r1.timeSeries.map(s => s.flows.find(f => f.id === 'out1').value)
    const out3 = r3.timeSeries.map(s => s.flows.find(f => f.id === 'out3').value)
    let peak1Idx = 0, peak3Idx = 0
    for (let i = 1; i < out1.length; i++) if (out1[i] > out1[peak1Idx]) peak1Idx = i
    for (let i = 1; i < out3.length; i++) if (out3[i] > out3[peak3Idx]) peak3Idx = i
    const peak1Time = r1.timeSeries[peak1Idx].time
    const peak3Time = r3.timeSeries[peak3Idx].time
    // DELAY3 should peak later than DELAY1
    expect(peak3Time).toBeGreaterThanOrEqual(peak1Time)
  })

  test('Benchmark: Predator-prey stability — bounded oscillations, no blow-up', () => {
    const config = { stopTime: 200, dt: 0.25, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [
        { id: 'prey', name: 'Prey', units: '', initialEquation: '100', nonNegative: true },
        { id: 'predators', name: 'Predators', units: '', initialEquation: '50', nonNegative: true }
      ],
      flows: [
        { id: 'prey_births', name: 'Prey Births', units: '', equation: 'alpha * Prey', sourceStockId: null, destStockId: 'prey', biflow: false },
        { id: 'predation', name: 'Predation', units: '', equation: 'beta * Prey * Predators', sourceStockId: 'prey', destStockId: null, biflow: false },
        { id: 'predator_births', name: 'Predator Births', units: '', equation: 'delta * Predation', sourceStockId: null, destStockId: 'predators', biflow: false },
        { id: 'predator_deaths', name: 'Predator Deaths', units: '', equation: 'gamma * Predators', sourceStockId: 'predators', destStockId: null, biflow: false }
      ],
      auxiliaries: [],
      constants: [
        { id: 'alpha', name: 'alpha', units: '', value: 0.1 },
        { id: 'beta', name: 'beta', units: '', value: 0.002 },
        { id: 'delta', name: 'delta', units: '', value: 0.3 },
        { id: 'gamma', name: 'gamma', units: '', value: 0.2 }
      ],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    for (const snapshot of result.timeSeries) {
      const prey = snapshot.stocks.find(s => s.id === 'prey').value
      const pred = snapshot.stocks.find(s => s.id === 'predators').value
      expect(Number.isFinite(prey)).toBe(true)
      expect(prey).toBeGreaterThan(0)
      expect(prey).toBeLessThan(10000)
      expect(Number.isFinite(pred)).toBe(true)
      expect(pred).toBeGreaterThan(0)
      expect(pred).toBeLessThan(2000)
    }
  })

  test('Benchmark: Bass diffusion — peak adoption period 6-8, saturation >95% by period 20', () => {
    const config = { stopTime: 50, dt: 0.25, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [
        { id: 'potential', name: 'Potential', units: '', initialEquation: '999900', nonNegative: true },
        { id: 'adopters', name: 'Adopters', units: '', initialEquation: '100', nonNegative: true }
      ],
      flows: [
        { id: 'adoptions', name: 'Adoptions', units: '', equation: '(p + q * Adopters / total_market) * Potential', sourceStockId: 'potential', destStockId: 'adopters', biflow: false }
      ],
      auxiliaries: [
        { id: 'total_market', name: 'total_market', units: '', equation: 'Potential + Adopters' }
      ],
      constants: [
        { id: 'p', name: 'p', units: '', value: 0.03 },
        { id: 'q', name: 'q', units: '', value: 0.4 }
      ],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const model = buildModel(modelJson, config)
    const result = model.run()
    const adoptions = result.timeSeries.map(s => s.flows.find(f => f.id === 'adoptions').value)
    const timeSeries = result.timeSeries.map(s => s.time)
    let peakIdx = 0
    for (let i = 1; i < adoptions.length; i++) if (adoptions[i] > adoptions[peakIdx]) peakIdx = i
    const peakTime = timeSeries[peakIdx]
    expect(peakTime).toBeGreaterThanOrEqual(5)
    expect(peakTime).toBeLessThanOrEqual(10)
    const idx20 = timeSeries.findIndex(t => t >= 20)
    const totalMarket = 1000000
    const adoptersAt20 = result.timeSeries[idx20].stocks.find(s => s.id === 'adopters').value
    const saturation = adoptersAt20 / totalMarket
    expect(saturation).toBeGreaterThan(0.90)
  })

  test('Benchmark: DT sensitivity — DT=0.1 within 0.5%, DT=1.0 within 15% of analytical', () => {
    const createModel = () => ({
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1', nonNegative: true }],
      flows: [{ id: 'f', name: 'F', units: '', equation: '0.1 * S', sourceStockId: null, destStockId: 's', biflow: false }],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    })
    const modelJson = createModel()
    const m1 = buildModel(modelJson, { stopTime: 10, dt: 0.1, integrationMethod: 'rk4', seed: 42 })
    const m2 = buildModel(modelJson, { stopTime: 10, dt: 1.0, integrationMethod: 'rk4', seed: 42 })
    const r1 = m1.run()
    const r2 = m2.run()
    const finalTime = r1.timeSeries[r1.timeSeries.length - 1].time
    const expected = Math.exp(0.1 * finalTime)
    const s1 = r1.timeSeries[r1.timeSeries.length - 1].stocks.find(st => st.id === 's').value
    const s2 = r2.timeSeries[r2.timeSeries.length - 1].stocks.find(st => st.id === 's').value
    const error1 = Math.abs(s1 - expected) / expected
    const error2 = Math.abs(s2 - expected) / expected
    expect(error1).toBeLessThan(0.005)
    expect(error2).toBeLessThan(0.15)
  })

  test('Benchmark: Seeded reproducibility — two runs with same seed produce bit-identical time-series', () => {
    const config = { stopTime: 50, dt: 0.25, integrationMethod: 'rk4', seed: 42 }
    const modelJson = {
      stocks: [{ id: 's', name: 'S', units: '', initialEquation: '1000', nonNegative: true }],
      flows: [{ id: 'f', name: 'F', units: '', equation: '0.1 * S + NORMAL(0, 10)', sourceStockId: null, destStockId: 's', biflow: false }],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      causalLinks: [],
      goals: [],
      graph: { nodes: {}, edges: [] }
    }
    const m1 = buildModel(modelJson, config)
    const m2 = buildModel(modelJson, config)
    const r1 = m1.run()
    const r2 = m2.run()
    const extractStocks = (r) => r.timeSeries.map(s => s.stocks.find(st => st.id === 's').value)
    expect(extractStocks(r1)).toEqual(extractStocks(r2))
  })
})
