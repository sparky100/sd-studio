export function detectLoops(model) {
  const adjacency = new Map()
  const polarityMap = new Map()

  function addEdge(from, to, polarity = '+') {
    if (!adjacency.has(from)) adjacency.set(from, [])
    if (!adjacency.get(from).includes(to)) {
      adjacency.get(from).push(to)
    }
    const key = `${from}->${to}`
    polarityMap.set(key, polarity)
  }

  const causalLinks = Array.isArray(model.causalLinks) ? model.causalLinks : []
  const flows = Array.isArray(model.flows) ? model.flows : []

  causalLinks.forEach(link => {
    addEdge(link.fromId, link.toId, link.polarity || '+')
  })

  flows.forEach(flow => {
    if (flow.sourceStockId) {
      addEdge(flow.sourceStockId, flow.id, '+')
      addEdge(flow.id, flow.sourceStockId, '-')
    }
    if (flow.destStockId) {
      addEdge(flow.id, flow.destStockId, '+')
    }
  })

  const allNodes = new Set()
  adjacency.forEach((targets, source) => {
    allNodes.add(source)
    targets.forEach(t => allNodes.add(t))
  })

  const cycles = []

  function findCyclesFromNode(start) {
    const stack = [[start, [start]]]
    
    while (stack.length > 0) {
      const [node, path] = stack.pop()
      const neighbors = adjacency.get(node) || []
      
      for (const neighbor of neighbors) {
        if (neighbor === start && path.length > 1) {
          cycles.push([...path])
        } else if (!path.includes(neighbor)) {
          stack.push([neighbor, [...path, neighbor]])
        }
      }
    }
  }

  allNodes.forEach(node => {
    findCyclesFromNode(node)
  })

  const uniqueCycles = []
  const seenSignatures = new Set()

  cycles.forEach(cycle => {
    const minIdx = cycle.indexOf(cycle.reduce((min, v, i) => v < min ? v : min))
    const normalized = [...cycle.slice(minIdx), ...cycle.slice(0, minIdx)]
    const reverse = [...cycle].reverse()
    const minIdxRev = reverse.indexOf(reverse.reduce((min, v, i) => v < min ? v : min))
    const normalizedRev = [...reverse.slice(minIdxRev), ...reverse.slice(0, minIdxRev)]
    
    const sig1 = normalized.join(',')
    const sig2 = normalizedRev.join(',')
    const sig = sig1 < sig2 ? sig1 : sig2
    
    if (!seenSignatures.has(sig)) {
      seenSignatures.add(sig)
      uniqueCycles.push(normalized)
    }
  })

  const reinforcing = []
  const balancing = []

  uniqueCycles.forEach((cycle, index) => {
    let negativeCount = 0
    
    for (let i = 0; i < cycle.length; i++) {
      const from = cycle[i]
      const to = cycle[(i + 1) % cycle.length]
      const key = `${from}->${to}`
      const polarity = polarityMap.get(key) || '+'
      if (polarity === '-') {
        negativeCount++
      }
    }

    const isReinforcing = negativeCount % 2 === 0
    const type = isReinforcing ? 'R' : 'B'
    const targetArray = isReinforcing ? reinforcing : balancing
    const label = `${type}${targetArray.length + 1}`

    targetArray.push({
      id: `loop-${label}`,
      label,
      nodeIds: cycle,
      type,
    })
  })

  return { reinforcing, balancing }
}
