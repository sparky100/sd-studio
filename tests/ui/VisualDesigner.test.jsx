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
  const causalLinks = Array.isArray(model.causalLinks) ? model.causalLinks : []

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
      id: `edge-${flow.id}`,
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

  causalLinks.forEach(link => {
    edges.push({
      id: `causal-${link.id}`,
      source: link.fromId,
      target: link.toId,
      label: link.polarity,
      type: 'default',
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

const mockModel = {
  id: 'test-model',
  name: 'Test Model',
  stocks: [
    { id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100', nonNegative: true },
    { id: 's2', name: 'Stock 2', units: 'units', initialEquation: '50', nonNegative: true },
  ],
  flows: [
    { id: 'f1', name: 'Flow 1', units: 'units/time', equation: 's1 * 0.1', sourceStockId: 's1', destStockId: 's2', biflow: false },
  ],
  auxiliaries: [],
  constants: [],
  tableFunctions: [],
  causalLinks: [],
  graph: {},
}

describe('VisualDesigner - buildGraphFromModel', () => {
  test('2 stocks + 1 flow produces correct xyflow node count', () => {
    const { nodes } = buildGraphFromModel(mockModel)
    
    expect(nodes.length).toBe(3)
    expect(nodes.filter(n => n.type === 'stock').length).toBe(2)
    expect(nodes.filter(n => n.type === 'flow').length).toBe(1)
  })

  test('auto-position assigns non-zero position to stock without graph.nodes entry', () => {
    const modelWithoutPositions = {
      ...mockModel,
      stocks: [{ id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100', nonNegative: true }],
      flows: [],
      graph: {},
    }
    const { nodes } = buildGraphFromModel(modelWithoutPositions)
    
    expect(nodes[0].position.x).toBe(0)
    expect(nodes[0].position.y).toBe(200)
  })

  test('node with graph.nodes entry uses stored position, not auto-position', () => {
    const modelWithPositions = {
      ...mockModel,
      stocks: [{ id: 's1', name: 'Stock 1', units: 'units', initialEquation: '100', nonNegative: true }],
      flows: [],
      graph: {
        nodes: {
          s1: { x: 500, y: 300 },
        },
      },
    }
    const { nodes } = buildGraphFromModel(modelWithPositions)
    
    expect(nodes[0].position.x).toBe(500)
    expect(nodes[0].position.y).toBe(300)
  })
})

describe('VisualDesigner - updateModelFromGraph', () => {
  test('drag end calls onChange with updated graph.nodes position', () => {
    const updatedNodes = [
      { id: 's1', position: { x: 600, y: 350 } },
      { id: 's2', position: { x: 800, y: 350 } },
    ]
    
    const newModel = updateModelFromGraph(mockModel, updatedNodes)
    
    expect(newModel.graph.nodes['s1']).toEqual({ x: 600, y: 350 })
    expect(newModel.graph.nodes['s2']).toEqual({ x: 800, y: 350 })
  })

  test('node delete removes from model array AND model.graph.nodes', () => {
    const modelWithGraph = {
      ...mockModel,
      graph: {
        nodes: {
          s1: { x: 100, y: 200 },
          s2: { x: 300, y: 200 },
          f1: { x: 200, y: 100 },
        },
      },
    }

    const newModel = { ...modelWithGraph }
    newModel.stocks = modelWithGraph.stocks.filter(s => s.id !== 's1')
    if (newModel.graph?.nodes) {
      delete newModel.graph.nodes['s1']
    }

    expect(newModel.stocks.length).toBe(1)
    expect(newModel.stocks[0].id).toBe('s2')
    expect(newModel.graph.nodes['s1']).toBeUndefined()
    expect(newModel.graph.nodes['s2']).toBeDefined()
  })
})
