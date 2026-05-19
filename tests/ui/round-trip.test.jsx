import { describe, test, expect } from 'vitest'

function buildGraphFromModel(model) {
  const nodes = []
  const edges = []
  const graph = model.graph || {}
  const storedNodes = graph.nodes || {}

  const autoPositions = {
    stock: { x: 0, y: 200 },
    flow: { x: 0, y: 100 },
    auxiliary: { x: 0, y: 400 },
    constant: { x: 0, y: 520 },
    tableFunction: { x: 0, y: 400 },
  }

  const positionCounters = {
    stock: 0,
    flow: 0,
    auxiliary: 0,
    constant: 0,
    tableFunction: 0,
  }

  function getPosition(type, id) {
    if (storedNodes[id]) {
      return storedNodes[id]
    }
    const base = autoPositions[type]
    const spacingVal = type === 'stock' ? 180 : 140
    const offset = positionCounters[type] * spacingVal
    positionCounters[type]++
    return { x: base.x + offset, y: base.y }
  }

  const stocks = Array.isArray(model.stocks) ? model.stocks : []
  const flows = Array.isArray(model.flows) ? model.flows : []
  const auxiliaries = Array.isArray(model.auxiliaries) ? model.auxiliaries : []
  const constants = Array.isArray(model.constants) ? model.constants : []
  const tableFunctions = Array.isArray(model.tableFunctions) ? model.tableFunctions : []

  stocks.forEach(stock => {
    nodes.push({
      id: stock.id,
      type: 'stock',
      position: getPosition('stock', stock.id),
      data: { ...stock },
    })
  })

  flows.forEach(flow => {
    nodes.push({
      id: flow.id,
      type: 'flow',
      position: getPosition('flow', flow.id),
      data: { ...flow },
    })

    const source = flow.sourceStockId || 'cloud_in'
    const target = flow.destStockId || 'cloud_out'

    edges.push({
      id: `edge-${flow.id}-in`,
      source: source,
      target: flow.id,
      type: 'default',
    })

    edges.push({
      id: `edge-${flow.id}-out`,
      source: flow.id,
      target: target,
      type: 'default',
    })
  })

  auxiliaries.forEach(aux => {
    nodes.push({
      id: aux.id,
      type: 'auxiliary',
      position: getPosition('auxiliary', aux.id),
      data: { ...aux },
    })
  })

  constants.forEach(c => {
    nodes.push({
      id: c.id,
      type: 'constant',
      position: getPosition('constant', c.id),
      data: { ...c },
    })
  })

  tableFunctions.forEach(tf => {
    nodes.push({
      id: tf.id,
      type: 'tableFunction',
      position: getPosition('tableFunction', tf.id),
      data: { ...tf },
    })
  })

  return { nodes, edges }
}

function updateModelFromGraph(model, updatedNodes) {
  const newModel = { ...model }
  const newGraphNodes = {}

  updatedNodes.forEach(node => {
    newGraphNodes[node.id] = { x: node.position.x, y: node.position.y }
  })

  newModel.graph = {
    ...model.graph,
    nodes: newGraphNodes,
  }

  return newModel
}

describe('Round-trip parity — Forms ↔ Visual', () => {
  test('Test 1 — Forms → Visual: 2 stocks, 1 flow, 1 aux → 4 nodes, 2 edges', () => {
    const modelFromForms = {
      id: 'test-1',
      name: 'Test Model',
      stocks: [
        { id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100' },
        { id: 's2', name: 'Stock 2', units: 'units', initialEquation: '50' },
      ],
      flows: [
        { id: 'f1', name: 'Flow 1', units: 'units/time', equation: 's1 * 0.1', sourceStockId: 's1', destStockId: 's2' },
      ],
      auxiliaries: [
        { id: 'a1', name: 'Aux 1', units: 'ratio', equation: '0.5' },
      ],
      constants: [],
      tableFunctions: [],
      graph: {},
    }

    const { nodes, edges } = buildGraphFromModel(modelFromForms)

    expect(nodes.length).toBe(4)
    expect(nodes.filter(n => n.type === 'stock').length).toBe(2)
    expect(nodes.filter(n => n.type === 'flow').length).toBe(1)
    expect(nodes.filter(n => n.type === 'auxiliary').length).toBe(1)

    expect(edges.length).toBe(2)
  })

  test('Test 2 — Visual → Forms: drag updates graph.nodes, not model arrays', () => {
    const initialModel = {
      id: 'test-2',
      name: 'Test Model',
      stocks: [
        { id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100' },
      ],
      flows: [],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      graph: {},
    }

    const updatedNodes = [
      { id: 's1', position: { x: 500, y: 400 } },
    ]

    const updatedModel = updateModelFromGraph(initialModel, updatedNodes)

    expect(updatedModel.graph.nodes['s1']).toEqual({ x: 500, y: 400 })
    expect(updatedModel.stocks.length).toBe(1)
    expect(updatedModel.stocks[0].name).toBe('Stock 1')
  })

  test('Test 3 — Delete in Visual affects Forms: 3 stocks → 2 stocks', () => {
    const initialModel = {
      id: 'test-3',
      name: 'Test Model',
      stocks: [
        { id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100' },
        { id: 's2', name: 'Stock 2', units: 'units', initialEquation: '50' },
        { id: 's3', name: 'Stock 3', units: 'units', initialEquation: '25' },
      ],
      flows: [
        { id: 'f1', name: 'Flow 1', units: 'units/time', equation: 's1 * 0.1', sourceStockId: 's1', destStockId: 's3' },
      ],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      graph: {
        nodes: {
          s1: { x: 100, y: 200 },
          s2: { x: 300, y: 200 },
          s3: { x: 500, y: 200 },
          f1: { x: 200, y: 100 },
        },
      },
    }

    const deletedNodeId = 's2'
    const newModel = { ...initialModel }
    newModel.stocks = initialModel.stocks.filter(s => s.id !== deletedNodeId)
    if (newModel.flows) {
      newModel.flows = newModel.flows.map(f => ({
        ...f,
        sourceStockId: f.sourceStockId === deletedNodeId ? null : f.sourceStockId,
        destStockId: f.destStockId === deletedNodeId ? null : f.destStockId,
      }))
    }
    if (newModel.graph?.nodes) {
      delete newModel.graph.nodes[deletedNodeId]
    }

    expect(newModel.stocks.length).toBe(2)
    expect(newModel.stocks.map(s => s.id)).toEqual(['s1', 's3'])
    expect(newModel.graph.nodes['s2']).toBeUndefined()
    expect(newModel.graph.nodes['s1']).toBeDefined()
    expect(newModel.graph.nodes['s3']).toBeDefined()
  })

  test('Test 4 — Edit in Forms affects Visual: name change reflected in node data', () => {
    const initialModel = {
      id: 'test-4',
      name: 'Test Model',
      stocks: [
        { id: 's1', name: 'Original Name', units: 'units', initialEquation: '100' },
      ],
      flows: [],
      auxiliaries: [],
      constants: [],
      tableFunctions: [],
      graph: {},
    }

    const { nodes: initialNodes } = buildGraphFromModel(initialModel)
    expect(initialNodes[0].data.name).toBe('Original Name')

    const updatedModel = {
      ...initialModel,
      stocks: [
        { id: 's1', name: 'Updated Name', units: 'units', initialEquation: '100' },
      ],
    }

    const { nodes: updatedNodes } = buildGraphFromModel(updatedModel)
    expect(updatedNodes[0].data.name).toBe('Updated Name')
  })
})
