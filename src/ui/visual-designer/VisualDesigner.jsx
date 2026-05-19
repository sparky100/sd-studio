import React, { useCallback, useMemo, useState, useEffect } from 'react'
import {
  ReactFlow,
  useNodesState,
  useEdgesState,
  Controls,
  Background,
  MiniMap,
  useReactFlow,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import StockNode from './nodes/StockNode.jsx'
import FlowNode from './nodes/FlowNode.jsx'
import AuxiliaryNode from './nodes/AuxiliaryNode.jsx'
import ConstantNode from './nodes/ConstantNode.jsx'
import TableFunctionNode from './nodes/TableFunctionNode.jsx'
import CausalLinkEdge from './edges/CausalLinkEdge.jsx'
import InspectorPanel from './InspectorPanel.jsx'
import { detectLoops } from '../../engine/loops.js'
import { colors, spacing, typography, radii } from '../shared/tokens.js'

const nodeTypes = {
  stock: StockNode,
  flow: FlowNode,
  auxiliary: AuxiliaryNode,
  constant: ConstantNode,
  tableFunction: TableFunctionNode,
}

const edgeTypes = {
  causal: CausalLinkEdge,
}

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

  causalLinks.forEach(link => {
    edges.push({
      id: `causal-${link.id}`,
      source: link.fromId,
      target: link.toId,
      type: 'causal',
      data: { polarity: link.polarity || '+', linkId: link.id },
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

function LoopsPanel({ loops, onHoverLoop, highlightedNodes }) {
  const allLoops = [...(loops.reinforcing || []), ...(loops.balancing || [])]

  return (
    <div style={{
      position: 'absolute',
      bottom: spacing.md,
      left: spacing.md,
      backgroundColor: colors.white,
      border: `1px solid ${colors.gray200}`,
      borderRadius: radii.md,
      padding: spacing.sm,
      boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
      zIndex: 1000,
      maxWidth: '200px',
    }}>
      <div style={{
        fontSize: typography.fontSizeXs,
        fontWeight: typography.fontWeightSemibold,
        marginBottom: spacing.xs,
        color: colors.gray600,
      }}>
        Feedback Loops
      </div>
      {allLoops.length === 0 ? (
        <div style={{ fontSize: typography.fontSizeXs, color: colors.gray400 }}>
          No feedback loops detected
        </div>
      ) : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: spacing.xs }}>
          {allLoops.map(loop => (
            <span
              key={loop.id}
              onMouseEnter={() => onHoverLoop(loop)}
              onMouseLeave={() => onHoverLoop(null)}
              style={{
                display: 'inline-block',
                padding: '2px 6px',
                fontSize: typography.fontSizeXs,
                fontWeight: typography.fontWeightSemibold,
                borderRadius: radii.sm,
                backgroundColor: loop.type === 'R' ? colors.green500 + '30' : colors.amber500 + '30',
                color: loop.type === 'R' ? colors.green600 : colors.amber600,
                border: highlightedNodes?.includes(loop.nodeIds[0]) ? `2px solid ${colors.blue600}` : '1px solid transparent',
                cursor: 'pointer',
              }}
            >
              {loop.label}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export default function VisualDesigner({ model, onChange }) {
  const { nodes: initialNodes, edges: initialEdges } = useMemo(
    () => buildGraphFromModel(model),
    [model]
  )

  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState(initialEdges)
  const [selectedNodeId, setSelectedNodeId] = useState(null)
  const [highlightedNodes, setHighlightedNodes] = useState(null)
  const [loops, setLoops] = useState({ reinforcing: [], balancing: [] })

  useEffect(() => {
    const detectedLoops = detectLoops(model)
    setLoops(detectedLoops)
  }, [model])

  const onNodeClick = useCallback((event, node) => {
    setSelectedNodeId(node.id)
  }, [])

  const onPaneClick = useCallback(() => {
    setSelectedNodeId(null)
  }, [])

  const onConnect = useCallback((connection) => {
    const { source, target } = connection

    const isFlowConnection = 
      (model.flows || []).some(f => f.id === source || f.id === target)
    const isStockConnection = 
      (model.stocks || []).some(s => s.id === source || s.id === target)

    if (isFlowConnection && isStockConnection) {
      const flow = (model.flows || []).find(f => f.id === source || f.id === target)
      if (flow) {
        const newModel = { ...model }
        newModel.flows = model.flows.map(f => {
          if (f.id === flow.id) {
            if ((model.stocks || []).some(s => s.id === source)) {
              return { ...f, sourceStockId: source }
            }
            if ((model.stocks || []).some(s => s.id === target)) {
              return { ...f, destStockId: target }
            }
          }
          return f
        })
        onChange(newModel)
        return
      }
    }

    const newLink = {
      id: `link-${Date.now()}`,
      fromId: source,
      toId: target,
      polarity: '+',
    }

    const newModel = {
      ...model,
      causalLinks: [...(model.causalLinks || []), newLink],
    }

    onChange(newModel)
  }, [model, onChange])

  const onEdgeClick = useCallback((event, edge) => {
    if (edge.type === 'causal' && edge.data?.linkId) {
      const linkId = edge.data.linkId
      const currentPolarity = edge.data.polarity || '+'
      const newPolarity = currentPolarity === '+' ? '-' : '+'

      const newModel = {
        ...model,
        causalLinks: (model.causalLinks || []).map(link =>
          link.id === linkId ? { ...link, polarity: newPolarity } : link
        ),
      }

      onChange(newModel)
    }
  }, [model, onChange])

  const onNodesChangeWrapped = useCallback((changes) => {
    onNodesChange(changes)

    changes.forEach(change => {
      if (change.type === 'remove') {
        const nodeId = change.id
        const newModel = { ...model }

        if ((model.stocks || []).find(s => s.id === nodeId)) {
          newModel.stocks = model.stocks.filter(s => s.id !== nodeId)
          if (newModel.flows) {
            newModel.flows = newModel.flows.map(f => ({
              ...f,
              sourceStockId: f.sourceStockId === nodeId ? null : f.sourceStockId,
              destStockId: f.destStockId === nodeId ? null : f.destStockId,
            }))
          }
        } else if ((model.flows || []).find(f => f.id === nodeId)) {
          newModel.flows = model.flows.filter(f => f.id !== nodeId)
        } else if ((model.auxiliaries || []).find(a => a.id === nodeId)) {
          newModel.auxiliaries = model.auxiliaries.filter(a => a.id !== nodeId)
        } else if ((model.constants || []).find(c => c.id === nodeId)) {
          newModel.constants = model.constants.filter(c => c.id !== nodeId)
        } else if ((model.tableFunctions || []).find(t => t.id === nodeId)) {
          newModel.tableFunctions = model.tableFunctions.filter(t => t.id !== nodeId)
        }

        if (newModel.graph?.nodes) {
          delete newModel.graph.nodes[nodeId]
        }

        onChange(newModel)
      }
    })

    const dragEndChange = changes.find(c => c.type === 'position' && c.dragging === false)
    if (dragEndChange) {
      const updatedNodes = nodes.map(n =>
        n.id === dragEndChange.id ? { ...n, position: dragEndChange.position } : n
      )
      const newModel = updateModelFromGraph(model, updatedNodes)
      onChange(newModel)
    }
  }, [model, onChange, nodes, onNodesChange])

  const handleInspectorChange = useCallback((updatedModel) => {
    onChange(updatedModel)
  }, [onChange])

  const handleHoverLoop = useCallback((loop) => {
    if (loop) {
      setHighlightedNodes(loop.nodeIds)
    } else {
      setHighlightedNodes(null)
    }
  }, [])

  const getSelectedNodeData = useCallback(() => {
    if (!selectedNodeId) return null
    const node = nodes.find(n => n.id === selectedNodeId)
    if (!node) return null

    let type = null
    if ((model.stocks || []).find(s => s.id === selectedNodeId)) type = 'stock'
    else if ((model.flows || []).find(f => f.id === selectedNodeId)) type = 'flow'
    else if ((model.auxiliaries || []).find(a => a.id === selectedNodeId)) type = 'auxiliary'
    else if ((model.constants || []).find(c => c.id === selectedNodeId)) type = 'constant'
    else if ((model.tableFunctions || []).find(t => t.id === selectedNodeId)) type = 'tableFunction'

    return { id: selectedNodeId, type, data: node.data }
  }, [selectedNodeId, nodes, model])

  const selectedNode = getSelectedNodeData()

  const getNodeStyles = useCallback((node) => {
    if (!highlightedNodes) return {}
    if (highlightedNodes.includes(node.id)) {
      return {
        boxShadow: `0 0 0 3px ${colors.blue600}`,
      }
    }
    return {}
  }, [highlightedNodes])

  const styledNodes = useMemo(() => {
    return nodes.map(node => ({
      ...node,
      style: { ...node.style, ...getNodeStyles(node) },
    }))
  }, [nodes, highlightedNodes, getNodeStyles])

  return (
    <div style={{ display: 'flex', height: '100%', width: '100%' }}>
      <div style={{ flex: 1, position: 'relative' }}>
        <ReactFlow
          nodes={styledNodes}
          edges={edges}
          onNodesChange={onNodesChangeWrapped}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={onNodeClick}
          onEdgeClick={onEdgeClick}
          onPaneClick={onPaneClick}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          fitView
          attributionPosition="bottom-left"
        >
          <Controls />
          <Background />
          <MiniMap
            nodeColor={(node) => {
              switch (node.type) {
                case 'stock': return colors.sdStock?.fill || '#D6EAF8'
                case 'flow': return colors.sdFlow?.fill || '#D5F5E3'
                case 'auxiliary': return colors.sdAux?.fill || '#FDEBD0'
                case 'constant': return colors.sdConstant?.fill || '#F2F3F4'
                case 'tableFunction': return colors.sdTable?.fill || '#F5EEF8'
                default: return colors.gray300
              }
            }}
            style={{ backgroundColor: colors.white, border: `1px solid ${colors.gray200}` }}
          />
        </ReactFlow>
        <LoopsPanel
          loops={loops}
          onHoverLoop={handleHoverLoop}
          highlightedNodes={highlightedNodes}
        />
      </div>
      {selectedNode && (
        <InspectorPanel
          selectedId={selectedNode.id}
          selectedType={selectedNode.type}
          model={model}
          onChange={handleInspectorChange}
        />
      )}
    </div>
  )
}
