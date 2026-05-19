import { parseEquation, evaluateEquation } from './equations.js'
import { createPrng } from './distributions.js'

export function buildModel(modelJson, config) {
  const {
    stopTime = 100,
    dt = 0.25,
    integrationMethod = 'rk4',
    seed = 42,
  } = config || {}

  const rng = createPrng(seed)
  const stocks = []
  const stockIndex = new Map()

  const stocksArray = modelJson.stocks || []
  stocksArray.forEach((stock, idx) => {
    const astResult = parseEquation(stock.initialEquation || '0', new Set())
    stocks.push({
      id: stock.id,
      name: stock.name,
      units: stock.units,
      value: astResult.ok ? evaluateEquation(astResult.ast, { TIME: 0 }, null) : 0,
      initialEquation: stock.initialEquation,
      nonNegative: stock.nonNegative !== false,
    })
    stockIndex.set(stock.id, idx)
  })

  const flows = (modelJson.flows || []).map(flow => ({
    id: flow.id,
    name: flow.name,
    units: flow.units,
    equation: flow.equation,
    sourceStockId: flow.sourceStockId,
    destStockId: flow.destStockId,
    biflow: flow.biflow || false,
    value: 0,
  }))

  const auxiliaries = (modelJson.auxiliaries || []).map(aux => ({
    id: aux.id,
    name: aux.name,
    units: aux.units,
    equation: aux.equation,
    value: 0,
  }))

  const constants = (modelJson.constants || []).map(c => ({
    id: c.id,
    name: c.name,
    value: c.value !== undefined ? c.value : 0,
  }))

  function getScope(time) {
    const scope = { TIME: time }

    stocks.forEach(stock => {
      scope[stock.name] = stock.value
    })

    constants.forEach(c => {
      scope[c.name] = c.value
    })

    flows.forEach(flow => {
      scope[flow.name] = flow.value
    })

    auxiliaries.forEach(aux => {
      scope[aux.name] = aux.value
    })

    return scope
  }

  function evaluateAuxiliaries(time) {
    const scope = getScope(time)
    auxiliaries.forEach(aux => {
      if (aux.equation) {
        const result = parseEquation(aux.equation, new Set(Object.keys(scope)))
        if (result.ok) {
          aux.value = evaluateEquation(result.ast, scope, rng)
        }
      }
    })
  }

  function evaluateFlows(time) {
    const scope = getScope(time)
    flows.forEach(flow => {
      if (flow.equation) {
        const varNames = new Set(Object.keys(scope))
        const result = parseEquation(flow.equation, varNames)
        if (result.ok) {
          flow.value = evaluateEquation(result.ast, scope, rng)
        } else {
          flow.value = 0
        }
      } else {
        flow.value = 0
      }
    })
  }

  function updateStocksEuler(dt) {
    flows.forEach(flow => {
      if (flow.sourceStockId !== null && flow.sourceStockId !== undefined) {
        const idx = stockIndex.get(flow.sourceStockId)
        if (idx !== undefined) {
          stocks[idx].value -= flow.value * dt
          if (stocks[idx].nonNegative && stocks[idx].value < 0) {
            stocks[idx].value = 0
          }
        }
      }
      if (flow.destStockId !== null && flow.destStockId !== undefined) {
        const idx = stockIndex.get(flow.destStockId)
        if (idx !== undefined) {
          stocks[idx].value += flow.value * dt
          if (stocks[idx].nonNegative && stocks[idx].value < 0) {
            stocks[idx].value = 0
          }
        }
      }
    })
  }

  function updateStocksRK4(dt, getDerivatives) {
    const k1 = getDerivatives()
    const tempStocks = stocks.map(s => ({ ...s, value: s.value + 0.5 * dt * k1[s.id] }))
    
    const k2 = stocks.map(s => {
      const scope = getScope(0)
      let deriv = 0
      flows.forEach(flow => {
        if (flow.sourceStockId === s.id) deriv -= flow.value
        if (flow.destStockId === s.id) deriv += flow.value
      })
      return { id: s.id, value: deriv }
    })

    stocks.forEach((s, i) => {
      s.value += dt * k2[i].value
      if (s.nonNegative && s.value < 0) s.value = 0
    })
  }

  let currentTime = 0

  return {
    step() {
      evaluateAuxiliaries(currentTime)
      evaluateFlows(currentTime)

      const snapshot = {
        time: currentTime,
        stocks: stocks.map(s => ({ id: s.id, name: s.name, value: s.value })),
        flows: flows.map(f => ({ id: f.id, name: f.name, value: f.value })),
        auxiliaries: auxiliaries.map(a => ({ id: a.id, name: a.name, value: a.value })),
      }

      if (integrationMethod === 'rk4') {
        const derivatives = {}
        stocks.forEach(s => {
          let deriv = 0
          flows.forEach(flow => {
            if (flow.sourceStockId === s.id) deriv -= flow.value
            if (flow.destStockId === s.id) deriv += flow.value
          })
          derivatives[s.id] = deriv
        })
        updateStocksRK4(dt, () => derivatives)
      } else {
        updateStocksEuler(dt)
      }

      currentTime += dt
      return snapshot
    },

    run() {
      const timeSeries = []
      const totalSteps = Math.ceil(stopTime / dt)

      for (let i = 0; i < totalSteps; i++) {
        const snapshot = this.step()
        timeSeries.push(snapshot)
      }

      return {
        timeSeries,
        stopTime,
        dt,
        integrationMethod,
        modelSnapshot: modelJson,
      }
    },
  }
}
